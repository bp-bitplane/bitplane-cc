/**
 * Hosts across gateways. A host is keyed by (gateway URL, host id), a plane
 * by (gateway URL, host id, plane id): the backend sends planes and create
 * jobs under a key joining the three, so the same plane id on two hosts is
 * two planes.
 */
import type { DaemonStatus, GatewayView, HostKey, HostStatus, HostView } from "../ipc";
import type { State } from "./store";

const SEPARATOR = "\u001f";

/** What cc says instead of offering a restart on a user-run host. */
export const USER_RUN_HINT = "This daemon is run on the host; restart it there";

/** Host colours, by position in the host list across gateways. */
export const HOST_COLOURS = ["#4cb8b4", "#e9a6ff", "#ffcf6b", "#8fd3ff", "#ff9f8a", "#b6e388"];

/** A host's key as one string, for records. */
export function hostId(key: HostKey): string {
  return `${key.gateway}${SEPARATOR}${key.host}`;
}

export function hostKeyOf(id: string): HostKey | null {
  const [gateway, host, ...rest] = id.split(SEPARATOR);
  return gateway !== undefined && host !== undefined && rest.length === 0
    ? { gateway, host }
    : null;
}

export function planeKey(host: HostKey, id: string): string {
  return `${host.gateway}${SEPARATOR}${host.host}${SEPARATOR}${id}`;
}

/** The host a plane key names; `null` for a bare id. */
export function hostOfPlane(key: string): HostKey | null {
  const parts = key.split(SEPARATOR);
  return parts.length >= 3 ? { gateway: parts[0] ?? "", host: parts[1] ?? "" } : null;
}

/** A plane key's own id on its host. */
export function planeName(key: string): string {
  const parts = key.split(SEPARATOR);
  return parts.length >= 3 ? parts.slice(2).join(SEPARATOR) : key;
}

/** Every listed host, with its gateway, in list order. */
export function allHosts(gateways: GatewayView[]): { gateway: GatewayView; host: HostView }[] {
  return gateways.flatMap((gateway) => gateway.hosts.map((host) => ({ gateway, host })));
}

export function findHost(
  gateways: GatewayView[],
  id: string,
): { gateway: GatewayView; host: HostView } | undefined {
  return allHosts(gateways).find(({ host }) => hostId(host.key) === id);
}

export function gatewayOf(gateways: GatewayView[], key: HostKey): GatewayView | undefined {
  return gateways.find((gateway) => gateway.url === key.gateway);
}

export function hostColour(gateways: GatewayView[], id: string): string {
  const index = allHosts(gateways).findIndex(({ host }) => hostId(host.key) === id);
  return index === -1 ? "#888" : (HOST_COLOURS[index % HOST_COLOURS.length] ?? "#888");
}

/** A host's name: a gateway's `local` shows as the gateway's name. */
export function hostLabel(gateways: GatewayView[], key: HostKey): string {
  if (key.host !== "local") return key.host;
  return gatewayOf(gateways, key)?.name ?? key.host;
}

/** `<host> · via <gateway name>`. */
export function hostLongLabel(gateways: GatewayView[], key: HostKey): string {
  const gateway = gatewayOf(gateways, key)?.name ?? key.gateway;
  return `${hostLabel(gateways, key)} · via ${gateway}`;
}

/**
 * The gateway's daemon version when a gateway-run host's daemon is older:
 * an update is on offer. A newer daemon is not behind.
 */
export function updateAvailable(
  state: Pick<State, "gateways" | "daemons">,
  id: string,
): string | null {
  const found = findHost(state.gateways, id);
  const daemon = state.daemons[id];
  if (found?.host.run !== "gateway" || daemon?.kind !== "connected") return null;
  const status = found.gateway.status;
  if (status.kind !== "connected") return null;
  return compareVersions(daemon.version, status.daemonVersion) < 0 ? status.daemonVersion : null;
}

/** Orders release versions numerically: `0.10.0` is after `0.9.0`. */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) =>
    (version.split(/[-+]/)[0] ?? "").split(".").map((part) => Number.parseInt(part, 10) || 0);
  const [left, right] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export type HostState = HostStatus["state"] | "unreachable";

/**
 * A host's state for its dot: what its gateway reports, `ready` once cc's
 * own connection is up, `unreachable` while its gateway is, `restarting`
 * while either cc or the gateway says so.
 */
export function hostState(state: Pick<State, "gateways" | "daemons">, id: string): HostState {
  const found = findHost(state.gateways, id);
  if (!found) return "unknown";
  if (found.gateway.status.kind !== "connected") return "unreachable";
  const daemon = state.daemons[id];
  // Before cc's own connection drops with 4004, every client follows the gateway.
  if (daemon?.kind === "restarting" || found.host.status.state === "restarting") {
    return "restarting";
  }
  if (daemon?.kind === "connected") return "ready";
  return found.host.status.state;
}

const CONNECTING: DaemonStatus = { kind: "connecting" };

/** cc's connection to a host's daemon; `connecting` until it reports. */
export function daemonOf(state: Pick<State, "daemons">, id: string | null): DaemonStatus {
  return (id !== null ? state.daemons[id] : undefined) ?? CONNECTING;
}

/** A host that isn't connected shows its last planes greyed; unknown ones aren't. */
export function isStale(state: Pick<State, "daemons">, id: string): boolean {
  const daemon = state.daemons[id];
  return daemon !== undefined && daemon.kind !== "connected";
}

/** A known host whose connection dropped and is being retried; unknown ones aren't. */
export function isReconnecting(state: Pick<State, "daemons">, id: string): boolean {
  const kind = state.daemons[id]?.kind;
  return kind === "connecting" || kind === "failed";
}

/** The host a plane is on, as a host id. */
export function planeHostId(planeKey: string): string | null {
  const host = hostOfPlane(planeKey);
  return host ? hostId(host) : null;
}

/** The host cc reaches its own machine through: `local` on cc's own gateway. */
export function ownLocalHost(gateways: GatewayView[]): HostKey | null {
  const own = gateways.find((gateway) => gateway.own);
  return own ? { gateway: own.url, host: "local" } : null;
}

/** A host's icon: what its config names, else its transport's default. */
export function hostIcon(gateways: GatewayView[], key: HostKey): string {
  const host = gatewayOf(gateways, key)?.hosts.find((h) => h.key.host === key.host);
  return host?.icon ?? defaultHostIcon(host);
}

/** The icon a host without one of its own shows. */
export function defaultHostIcon(host: HostView | undefined): string {
  return host?.transport === "local" ? "laptop" : "server";
}
