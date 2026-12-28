import { GatewayHosts } from "@bitplane/protocol/schema";
import { DEFAULT_ACCENT } from "@bitplane/ui/accent";
import type { SettingsHost } from "@bitplane/ui/patterns";
import { Schema } from "effect";
import type { ComponentProps } from "react";
import type { CcSettingsStateData } from "../backend/state/CcSettingsState";
import type { HostSettingsPage } from "../backend/state/hostSettings";
import { gatewayPageView } from "../frontend/settings/gateway/gatewayPageView";
import type { HostPageActions } from "../frontend/settings/host/HostPage";
import type { SettingsActions, SettingsDialog } from "../frontend/settings/SettingsDialog";
import { daemonCardView, type SettingsPageId } from "../frontend/settings/settingsView";
import { daemonData } from "./daemonData";
import { GATEWAY_HELLO } from "./fakeWebSocket";

export const TEST_GATEWAY_URL = "ws://lab:7422";

export const TEST_CC: CcSettingsStateData = {
  path: "/localStorage",
  format: "JSON",
  file: { status: "ok", document: { accent: "#7c8cff", editor: { tabs: 2 } } },
  accent: "#7c8cff",
  defaultAccent: DEFAULT_ACCENT,
  gateways: [],
  warnings: [],
};

// The Settings dialog's props on a gateway at `ws://lab:7422` listing `local`, run by the
// gateway, and `box`, run on the host; `hostSettings` is `local`'s page. Every action is a spy
// unless `hostActions` gives it.
export function dialogProps({
  page,
  cc = TEST_CC,
  hostSettings,
  run = "gateway",
  gatewayHello = GATEWAY_HELLO,
  pendingRestart = false,
  tooOld = false,
  tones = new Map(),
  hostActions = {},
}: {
  page: SettingsPageId;
  cc?: CcSettingsStateData;
  hostSettings?: HostSettingsPage;
  run?: "gateway" | "user";
  gatewayHello?: typeof GATEWAY_HELLO;
  pendingRestart?: boolean;
  // The gateway can't say whether it waits for a restart.
  tooOld?: boolean;
  tones?: ReadonlyMap<string, SettingsHost["tone"]>;
  hostActions?: Partial<HostPageActions>;
}): ComponentProps<typeof SettingsDialog> & { actions: SettingsActions } {
  const daemons = new Map([["local", daemonData()]]);
  const gateway = {
    hosts: HOSTS,
    error: undefined,
    hello: gatewayHello,
    pendingRestart: tooOld ? undefined : pendingRestart,
  };
  const card = daemonCardView({
    state: "ready",
    run,
    local: true,
    data: daemons.get("local"),
    gatewayHello,
    page: hostSettings,
  });
  return {
    page,
    cc,
    gateway: gatewayPageView({
      url: TEST_GATEWAY_URL,
      gateway,
      gatewayNames: cc.gateways,
      daemons,
    }),
    tones,
    host: { card, page: hostSettings },
    actions: {
      onSelect: vi.fn(),
      onClose: vi.fn(),
      onAccent: vi.fn(async () => undefined),
      gateway: {
        onRename: vi.fn(async () => undefined),
        onIcon: vi.fn(async () => undefined),
        onRetry: vi.fn(),
        onOpenHost: vi.fn(),
      },
      host: {
        onEdit: vi.fn(),
        onSave: vi.fn(),
        onDiscard: vi.fn(),
        onRestart: vi.fn(),
        onInfo: vi.fn(),
        ...hostActions,
      },
    },
  };
}

const HOSTS = Schema.decodeUnknownSync(GatewayHosts)({
  hosts: [
    { id: "local", run: "gateway", transport: "local", status: { state: "ready" } },
    { id: "box", run: "user", transport: "system", savedIcon: "bug", status: { state: "ready" } },
  ],
}).hosts;
