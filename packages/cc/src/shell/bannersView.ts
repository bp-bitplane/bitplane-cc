import type { GatewayHost } from "@bitplane/protocol/schema";
import type { DaemonStateData } from "../state/DaemonState";
import type { GatewayStateData } from "../state/GatewayState";
import type { SelectedPlane, UiStateData } from "../state/UiState";
import { createJob } from "./mainView";

/** One banner over the main area, in stacking order. */
export type BannerView =
  | { readonly kind: "gatewayUnreachable"; readonly message: string }
  | { readonly kind: "daemonRestarting"; readonly hostId: string }
  | {
      readonly kind: "daemonRestartFailed";
      readonly hostId: string;
      readonly message: string;
      /** The gateway runs the daemon, so cc can restart it again. */
      readonly restartable: boolean;
    }
  | { readonly kind: "daemonUnreachable"; readonly hostId: string; readonly message: string }
  | {
      readonly kind: "moduleUnavailable";
      readonly hostId: string;
      readonly module: string;
      readonly reason: string;
      /** The gateway runs the daemon, so cc can restart it. */
      readonly restartable: boolean;
    }
  | ({ readonly kind: "planeRootMissing" } & SelectedPlane)
  | ({ readonly kind: "postCreateFailed"; readonly job: string } & SelectedPlane)
  | { readonly kind: "hooksBlocked" }
  | { readonly kind: "agentTurnFailed"; readonly error: string; readonly message: string | null }
  | { readonly kind: "notice"; readonly message: string };

/** The banners for the host on screen: the selected plane's, else the gateway's local one. */
export function bannersView({
  gateway,
  daemons,
  ui,
  notice,
}: {
  gateway: GatewayStateData | undefined;
  daemons: ReadonlyMap<string, DaemonStateData | undefined>;
  ui: Pick<UiStateData, "selected" | "activeTab">;
  notice?: string;
}): BannerView[] {
  const banners: BannerView[] = [];
  if (gateway?.hosts !== undefined && gateway.error !== undefined)
    banners.push({ kind: "gatewayUnreachable", message: gateway.error });

  const hosts = gateway?.hosts ?? [];
  const host = shownHost(hosts, ui.selected);
  const data = host && daemons.get(host.id);
  if (host) banners.push(...hostBanners(host, data));

  const { selected } = ui;
  if (selected && data && host?.id === selected.hostId) {
    const plane =
      data.planes?.kind === "listed"
        ? data.planes.model.planes.find((p) => p.id === selected.planeId)
        : undefined;
    if (plane?.kind === "gone") banners.push({ kind: "planeRootMissing", ...selected });

    const job = createJob(data, selected.planeId);
    if (job?.status.state === "scriptFailed")
      banners.push({ kind: "postCreateFailed", job: job.id, ...selected });

    const agent = activeAgent(data, selected, ui.activeTab);
    if (agent?.tracking === "poll" && agent.state.kind !== "exited")
      banners.push({ kind: "hooksBlocked" });
    if (agent?.lastError)
      banners.push({
        kind: "agentTurnFailed",
        error: agent.lastError.error,
        message: agent.lastError.message ?? null,
      });
  }

  if (notice !== undefined) banners.push({ kind: "notice", message: notice });
  return banners;
}

function hostBanners(host: GatewayHost, data: DaemonStateData | undefined): BannerView[] {
  const hostId = host.id;
  const { status } = host;
  if (status.state === "restarting") return [{ kind: "daemonRestarting", hostId }];
  if (status.state === "error")
    return [
      status.phase === "shutdown"
        ? {
            kind: "daemonRestartFailed",
            hostId,
            message: status.message,
            restartable: host.run === "gateway",
          }
        : { kind: "daemonUnreachable", hostId, message: status.message },
    ];
  return (data?.hello?.capabilities ?? [])
    .filter((c) => !c.available)
    .map((c) => ({
      kind: "moduleUnavailable",
      hostId,
      module: c.module,
      reason: c.reason ?? "no reason given",
      restartable: host.run === "gateway",
    }));
}

function shownHost(hosts: readonly GatewayHost[], selected: SelectedPlane | null) {
  return selected
    ? hosts.find((h) => h.id === selected.hostId)
    : hosts.find((h) => h.transport === "local");
}

// The agent in the plane's active tab, else in its first.
function activeAgent(
  data: DaemonStateData,
  { hostId, planeId }: SelectedPlane,
  activeTab: UiStateData["activeTab"],
) {
  // An Adjutant session's agent runs in no terminal, and its tab shows what is wrong itself.
  const sessions = [...(data.sessions?.values() ?? []), ...(data.adjutant?.values() ?? [])]
    .filter((s) => s.plane === planeId || s.root === planeId)
    .sort((a, b) => a.seq - b.seq);
  const active = activeTab[hostId]?.[planeId];
  const session = sessions.find((s) => s.id === active) ?? sessions[0];
  if (!session) return undefined;
  return [...(data.agents?.values() ?? [])].find((a) => a.session === session.id);
}
