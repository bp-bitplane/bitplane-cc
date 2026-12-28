import type { GatewaySetting } from "../../../backend/state/CcSettingsState";
import type { DaemonStateData } from "../../../backend/state/DaemonState";
import type { GatewayStateData } from "../../../backend/state/GatewayState";
import { gatewayName } from "../../../backend/utils/gatewayUrl";
import { defaultIcon, type HostView } from "../../shell/gatewayView";
import { hostsView } from "../../shell/sidebarView";

// The browser's one gateway as its Settings page shows it. cc didn't start it, so cc
// neither restarts it nor reveals its config.
export interface GatewayPageView {
  readonly url: string;
  readonly name: string;
  readonly status: "connecting" | "connected" | "failed";
  readonly error?: string;
  readonly version?: string;
  readonly hosts: readonly GatewayPageHost[];
  // The gateway can't save changes, such as icons.
  readonly tooOld: boolean;
  readonly pendingRestart: boolean;
}

export interface GatewayPageHost extends HostView {
  // The icon the picker shows, saved or in use; null is the default.
  readonly pickedIcon: string | null;
  readonly defaultIcon: string;
  readonly colour: string;
  // A saved icon the gateway shows only after it restarts.
  readonly pendingIcon: boolean;
  readonly planes: number;
}

export function gatewayPageView({
  url,
  gateway,
  gatewayNames,
  daemons,
}: {
  url: string;
  gateway: GatewayStateData | undefined;
  gatewayNames: readonly GatewaySetting[];
  daemons: ReadonlyMap<string, DaemonStateData | undefined>;
}): GatewayPageView {
  const sidebar = hostsView({ gateway, daemons, filter: null });
  return {
    url,
    name: gatewayName(url, gatewayNames),
    status: sidebar.gateway.status,
    error: sidebar.gateway.error?.message,
    version: gateway?.hello?.gateway.version,
    hosts: sidebar.hosts.map((host, index) => {
      const { icon, savedIcon } = gateway?.hosts?.[index] ?? { icon: null, savedIcon: null };
      const planes = daemons.get(host.id)?.planes;
      return {
        ...host,
        pickedIcon: (savedIcon === null ? icon : savedIcon) || null,
        defaultIcon: defaultIcon(gateway?.hosts?.[index]),
        pendingIcon: savedIcon !== null,
        planes: planes?.kind === "listed" ? planes.model.planes.length : 0,
      };
    }),
    tooOld: gateway?.hosts !== undefined && gateway.pendingRestart === undefined,
    pendingRestart: gateway?.pendingRestart === true,
  };
}
