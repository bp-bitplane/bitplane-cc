import {
  HostFilter as Filter,
  type FilterGateway,
  HostAlert,
  type HostError,
} from "@bitplane/ui/patterns";
import { useShallow } from "zustand/react/shallow";
import {
  allHosts,
  hostColour,
  hostIcon,
  hostId,
  hostLabel,
  hostLongLabel,
  hostState,
  updateAvailable,
} from "../store/hosts";
import { retryDaemon, retryGateway, type State, setHostFilter, useStore } from "../store/store";

/**
 * One failing host, or a host behind an unreachable gateway; `host` is `null` for a gateway that
 * lists no hosts yet, which has no row of its own.
 */
export interface HostFailure {
  key: string;
  host: string | null;
  label: string;
  error: HostError;
  retry: () => void;
}

/** Every failure the host filter shows: all of them, or only the chosen host's. */
export function hostFailures(
  state: Pick<State, "gateways" | "daemons" | "hostFilter">,
): HostFailure[] {
  const failures: HostFailure[] = [];
  const shown = (id: string) => state.hostFilter === null || state.hostFilter === id;
  for (const gateway of state.gateways) {
    if (gateway.status.kind === "failed") {
      const error = { phase: "gateway", message: gateway.status.message };
      const retry = () => void retryGateway(gateway.url);
      if (gateway.hosts.length === 0 && state.hostFilter === null) {
        failures.push({ key: gateway.url, host: null, label: gateway.name, error, retry });
      }
      for (const host of gateway.hosts) {
        const id = hostId(host.key);
        if (!shown(id)) continue;
        failures.push({
          key: id,
          host: id,
          label: hostLabel(state.gateways, host.key),
          error,
          retry,
        });
      }
      continue;
    }
    for (const host of gateway.hosts) {
      const id = hostId(host.key);
      if (!shown(id)) continue;
      const daemon = state.daemons[id];
      const reported = host.status.state === "error" ? host.status : null;
      const failed = daemon?.kind === "failed" && !daemon.gateway ? daemon : null;
      if (daemon?.kind === "connected" || (!reported && !failed)) continue;
      failures.push({
        key: id,
        host: id,
        label: hostLabel(state.gateways, host.key),
        error: {
          phase: reported?.phase ?? "connect",
          message: reported?.message ?? failed?.message ?? "",
        },
        retry: () => void retryDaemon(id),
      });
    }
  }
  return failures;
}

/** The host filter at the end of the sidebar's tab row. `headers` says whether host sections show. */
export function HostFilter({ headers }: { headers: boolean }) {
  const filter = useStore((s) => s.hostFilter);
  const gateways = useStore((s) => s.gateways);
  const states = useStore(useShallow((s) => perHost(s, (id) => hostState(s, id))));
  const updates = useStore(useShallow((s) => perHost(s, (id) => updateAvailable(s, id))));
  const counts = useStore(
    useShallow((s) => {
      const counts: Record<string, number> = {};
      for (const plane of s.planes.planes) {
        const id = hostId(plane.host);
        counts[id] = (counts[id] ?? 0) + 1;
      }
      return counts;
    }),
  );
  const daemons = useStore((s) => s.daemons);
  const failures = hostFailures({ gateways, daemons, hostFilter: null });
  const byHost = new Map(failures.flatMap((f) => (f.host ? [[f.host, f.error] as const] : [])));
  // A failure needs the button's mark when no host header on screen shows it.
  const unshown = failures.find((f) =>
    f.host === null ? filter === null : !headers && (filter === null || filter === f.host),
  );
  const shown = gateways.map(
    (gateway): FilterGateway => ({
      name: gateway.name,
      url: gateway.url,
      status: gateway.status.kind,
      hosts: gateway.hosts.map((host) => {
        const id = hostId(host.key);
        return {
          id,
          label: hostLabel(gateways, host.key),
          title: hostLongLabel(gateways, host.key),
          colour: hostColour(gateways, id),
          icon: hostIcon(gateways, host.key),
          state: states[id] ?? "unknown",
          planes: counts[id] ?? 0,
          behind: updates[id] ?? undefined,
          error: byHost.get(id),
        };
      }),
    }),
  );
  return (
    <Filter
      gateways={shown}
      selected={filter}
      onSelect={setHostFilter}
      alert={
        unshown && <HostAlert host={unshown.label} error={unshown.error} onRetry={unshown.retry} />
      }
    />
  );
}

/** `value` for every host, by id. */
function perHost<T>(state: State, value: (id: string) => T): Record<string, T> {
  return Object.fromEntries(
    allHosts(state.gateways).map(({ host }) => [hostId(host.key), value(hostId(host.key))]),
  );
}
