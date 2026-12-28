import {
  type FilterGateway,
  type HostError,
  hostColour,
  RECENT_GROUPS,
  type RecentGroup,
  recentGroup,
} from "@bitplane/ui/patterns";
import type { DaemonStateData } from "../../backend/state/DaemonState";
import type { GatewayStateData } from "../../backend/state/GatewayState";
import type { SelectedPlane } from "../state/UiState";
import type { DaemonView, TabView } from "./daemonView";
import { type HostView, hostView } from "./gatewayView";

/** The gateway's hosts as the Sidebar and its host filter show them. */
export interface HostsView {
  readonly gateway: { readonly status: FilterGateway["status"]; readonly error?: HostError };
  /** Every host the gateway lists, in its order. */
  readonly hosts: readonly SidebarHost[];
  /** The one host the Sidebar shows; null shows every host. */
  readonly filter: string | null;
  /** The hosts the filter lets through. */
  readonly shown: readonly SidebarHost[];
}

export interface SidebarHost extends HostView {
  readonly colour: string;
  /** A click on its error mark restarts its daemon, which the gateway runs. */
  readonly retry: boolean;
  /** Its planes are the last ones cc saw: cc isn't connected to its daemon. */
  readonly stale: boolean;
}

/**
 * Each host's state: the gateway's report, `connecting` while cc's own connection to a ready
 * host's daemon is down, and `unreachable` for every host while the gateway is.
 */
export function hostsView({
  gateway,
  daemons,
  filter,
}: {
  gateway: GatewayStateData | undefined;
  daemons: ReadonlyMap<string, DaemonStateData | undefined>;
  filter: string | null;
}): HostsView {
  const error =
    gateway?.error !== undefined ? { phase: "gateway", message: gateway.error } : undefined;
  const hosts = (gateway?.hosts ?? []).map((host, index): SidebarHost => {
    const view = hostView(host);
    const connected = daemons.get(host.id)?.hello !== undefined;
    const state =
      error !== undefined
        ? "unreachable"
        : view.state === "ready" && !connected
          ? "connecting"
          : view.state;
    return {
      ...view,
      state,
      error: error ?? view.error,
      colour: hostColour(index),
      retry: state === "error" && host.run === "gateway",
      stale: state !== "ready",
    };
  });
  return {
    gateway: {
      status: error !== undefined ? "failed" : gateway?.hosts ? "connected" : "connecting",
      error,
    },
    hosts,
    filter,
    shown: filter === null ? hosts : hosts.filter((h) => h.id === filter),
  };
}

/**
 * The Sidebar's warning: the connected hosts whose login-shell capture failed, as their
 * `hello` says, in the gateway's order.
 */
export function envWarning(
  view: HostsView,
  daemons: ReadonlyMap<string, DaemonStateData | undefined>,
): string | undefined {
  const failed = view.hosts.flatMap((host) => {
    const error = daemons.get(host.id)?.hello?.settings.captureError;
    return error ? [{ id: host.id, error }] : [];
  });
  const [only] = failed;
  if (only === undefined) return undefined;
  if (failed.length === 1) {
    return `Login-shell environment failed on ${only.id}: ${only.error}; its sessions use the daemon's own environment.`;
  }
  const names = failed.map((f) => f.id).join(", ");
  return `Login-shell environment failed on ${failed.length} hosts (${names}); their sessions use the daemon's own environment.`;
}

/** A failure the host filter's button marks: one no host header on screen shows. */
export interface HostFailure {
  readonly label: string;
  readonly error: HostError;
  /** The host whose daemon a click restarts. */
  readonly restart?: string;
}

export function hostFailure(view: HostsView, headers: boolean): HostFailure | undefined {
  const { gateway } = view;
  if (gateway.error && view.hosts.length === 0 && view.filter === null)
    return { label: "gateway", error: gateway.error };
  if (headers) return undefined;
  const failing = view.shown.find((h) => h.error !== undefined);
  return (
    failing?.error && {
      label: failing.id,
      error: failing.error,
      restart: failing.retry ? failing.id : undefined,
    }
  );
}

export interface RecentGroupView {
  readonly id: RecentGroup;
  readonly label: string;
  readonly sessions: readonly RecentSession[];
}

export interface RecentSession {
  readonly hostId: string;
  readonly planeId: string;
  readonly tab: TabView;
  /** How long ago it last replied: `now`, `3m`, `2h`, `4d`; empty for never. */
  readonly time: string;
}

/**
 * Every session of `hosts`, the latest reply first, under labels for when it replied; a session
 * without one ranks after the rest, the newest first.
 */
export function recentView({
  hosts,
  daemons,
  now,
}: {
  hosts: readonly string[];
  daemons: ReadonlyMap<string, DaemonView>;
  now: number;
}): RecentGroupView[] {
  const sessions = hosts
    .flatMap((hostId) =>
      (daemons.get(hostId)?.planes ?? []).flatMap((plane) =>
        plane.tabs.map((tab) => ({ hostId, planeId: plane.id, tab })),
      ),
    )
    .sort((a, b) => b.tab.lastActiveAt - a.tab.lastActiveAt || b.tab.seq - a.tab.seq);
  return RECENT_GROUPS.flatMap(({ id, label }) => {
    const rows = sessions
      .filter(({ tab }) => recentGroup(tab.lastActiveAt, now) === id)
      .map((s) => ({ ...s, time: s.tab.lastActiveAt > 0 ? ago(s.tab.lastActiveAt, now) : "" }));
    return rows.length > 0 ? [{ id, label, sessions: rows }] : [];
  });
}

/** The planes of the shown hosts, in Sidebar order: what ⌘⌥↑/↓ and ⌘⌥1…9 step through. */
export function shownPlanes(
  hosts: HostsView,
  daemons: ReadonlyMap<string, DaemonView>,
): SelectedPlane[] {
  return hosts.shown.flatMap((host) =>
    (daemons.get(host.id)?.planes ?? []).map((plane) => ({ hostId: host.id, planeId: plane.id })),
  );
}

/** The plane `delta` rows from `selected`, wrapping; from none, the first or the last. */
export function planeAfter(
  planes: readonly SelectedPlane[],
  selected: SelectedPlane | null,
  delta: number,
): SelectedPlane | undefined {
  if (planes.length === 0) return undefined;
  const index = planes.findIndex(
    (p) => p.hostId === selected?.hostId && p.planeId === selected.planeId,
  );
  const start = index === -1 ? (delta > 0 ? -1 : 0) : index;
  return planes[(start + delta + planes.length) % planes.length];
}

/** What covers the selected plane's sessions while its host's daemon is out of reach. */
export function sessionOverlay(host: SidebarHost | undefined): string | undefined {
  if (host === undefined || host.state === "ready") return undefined;
  return host.state === "restarting" ? "Restarting daemon…" : `Reconnecting to ${host.id}…`;
}

function ago(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86_400)}d`;
}
