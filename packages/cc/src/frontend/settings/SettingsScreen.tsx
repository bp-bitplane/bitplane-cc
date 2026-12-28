import { applyAccent } from "@bitplane/ui/accent";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Cause, Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { type ReactNode, useEffect } from "react";
import type { DaemonStateData } from "../../backend/state/DaemonState";
import type { GatewayStateData } from "../../backend/state/GatewayState";
import {
  ccSettingsAtom,
  discardHostSettingsAtom,
  editHostSettingsAtom,
  hostSettingsAtom,
  loadHostSettingsAtom,
  retryGatewayAtom,
  saveHostSettingsAtom,
  setAccentAtom,
  setGatewayNameAtom,
  setHostIconAtom,
} from "../app/atoms";
import type { DialogState } from "../dialogs/dialogState";
import type { HostsView } from "../shell/sidebarView";
import { gatewayPageView } from "./gateway/gatewayPageView";
import { SettingsDialog } from "./SettingsDialog";
import {
  daemonCardView,
  hostOfPage,
  hostPage,
  hostTone,
  type SettingsPageId,
} from "./settingsView";

// The Settings dialog on the app's state: `page` is the open one, `children` the dialog
// nested over it.
export function SettingsScreen({
  page,
  gatewayUrl,
  gateway,
  daemons,
  hosts,
  setDialog,
  children,
}: {
  page: SettingsPageId;
  gatewayUrl: string;
  gateway: GatewayStateData | undefined;
  daemons: ReadonlyMap<string, DaemonStateData | undefined>;
  hosts: HostsView;
  setDialog: (dialog: DialogState | null) => void;
  children?: ReactNode;
}) {
  const cc = AsyncResult.getOrElse(useAtomValue(ccSettingsAtom), () => undefined);
  const setAccent = useAtomSet(setAccentAtom, { mode: "promiseExit" });
  const setGatewayName = useAtomSet(setGatewayNameAtom, { mode: "promiseExit" });
  const setHostIcon = useAtomSet(setHostIconAtom, { mode: "promiseExit" });
  const retryGateway = useAtomSet(retryGatewayAtom);
  const loadHost = useAtomSet(loadHostSettingsAtom);
  const editHost = useAtomSet(editHostSettingsAtom);
  const saveHost = useAtomSet(saveHostSettingsAtom);
  const discardHost = useAtomSet(discardHostSettingsAtom);

  const hostId = hostOfPage(page);
  const shownPage = AsyncResult.getOrElse(
    useAtomValue(hostSettingsAtom(hostId ?? "")),
    () => undefined,
  );
  const hostPageData = hostId === null ? undefined : shownPage;
  // Read on open, and again from the instance a daemon restart brings.
  const instance = hostId === null ? undefined : daemons.get(hostId)?.hello?.daemon.instance;
  useEffect(() => {
    if (hostId !== null && instance !== undefined) loadHost({ hostId });
  }, [hostId, instance, loadHost]);

  const view = gatewayPageView({
    url: gatewayUrl,
    gateway,
    gatewayNames: cc?.gateways ?? [],
    daemons,
  });
  const tones = new Map(
    view.hosts.map((h) => [
      h.id,
      hostTone(daemons.get(h.id)?.hello, h.id === hostId ? hostPageData : undefined),
    ]),
  );
  const sidebarHost = hosts.hosts.find((h) => h.id === hostId);
  const gatewayHost = gateway?.hosts?.find((h) => h.id === hostId);
  const card =
    hostId !== null && sidebarHost && gatewayHost
      ? daemonCardView({
          state: sidebarHost.state,
          run: gatewayHost.run,
          local: gatewayHost.transport === "local",
          error: sidebarHost.error?.message,
          data: daemons.get(hostId),
          gatewayHello: gateway?.hello,
          page: hostPageData,
        })
      : undefined;

  const open = (next: SettingsPageId) => setDialog({ kind: "settings", page: next });
  const nest = (nested: DialogState) => setDialog({ kind: "settings", page, nested });

  return (
    <SettingsDialog
      page={page}
      cc={cc}
      gateway={view}
      tones={tones}
      host={card && { card, page: hostPageData }}
      actions={{
        onSelect: open,
        onClose: () => setDialog(null),
        onAccent: async (accent) => {
          if (!cc) return undefined;
          applyAccent(accent, { defaultAccent: cc.defaultAccent });
          const failed = failure(await setAccent(accent));
          if (failed) applyAccent(cc.accent, { defaultAccent: cc.defaultAccent });
          return failed;
        },
        gateway: {
          onRename: async (name) => failure(await setGatewayName({ url: gatewayUrl, name })),
          onIcon: async (id, icon) => failure(await setHostIcon({ hostId: id, icon })),
          onRetry: () => retryGateway(),
          onOpenHost: (id) => open(hostPage(id)),
        },
        host: {
          onEdit: (edits) => hostId !== null && editHost({ hostId, edits }),
          onSave: () => hostId !== null && saveHost({ hostId }),
          onDiscard: () => hostId !== null && discardHost({ hostId }),
          onRestart: (update) =>
            hostId !== null && nest({ kind: "confirmRestart", hostId, update }),
          onInfo: () => hostId !== null && nest({ kind: "daemonInfo", hostId }),
        },
      }}
    >
      {children}
    </SettingsDialog>
  );
}

// Why `exit` failed, in one line; undefined when it succeeded.
function failure(exit: Exit.Exit<unknown, unknown>): string | undefined {
  if (Exit.isSuccess(exit)) return undefined;
  const error = Cause.squash(exit.cause);
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "object" && error !== null && "_tag" in error) return String(error._tag);
  return String(error);
}
