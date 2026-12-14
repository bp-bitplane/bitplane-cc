import { HostFilter as Filter, type FilterGateway, HostErrorBox } from "@bitplane/ui/patterns";
import { useShallow } from "zustand/react/shallow";
import {
  allHosts,
  hostColour,
  hostId,
  hostLabel,
  hostLongLabel,
  hostState,
  updateAvailable,
} from "../store/hosts";
import { retryDaemon, retryGateway, type State, setHostFilter, useStore } from "../store/store";

/** One failing host or unreachable gateway, as an error box shows it. */
export interface HostError {
  key: string;
  title: string;
  phase: string;
  message: string;
  retry: () => void;
}

/**
 * Every failing host and unreachable gateway, or only the chosen host's
 * (its gateway's when that is the one unreachable).
 */
export function hostErrors(state: Pick<State, "gateways" | "daemons" | "hostFilter">): HostError[] {
  const errors: HostError[] = [];
  for (const gateway of state.gateways) {
    if (gateway.status.kind === "failed") {
      const hosts = gateway.hosts.map((host) => hostId(host.key));
      if (state.hostFilter === null || hosts.includes(state.hostFilter)) {
        errors.push({
          key: gateway.url,
          title: gateway.name,
          phase: "gateway",
          message: gateway.status.message,
          retry: () => void retryGateway(gateway.url),
        });
      }
      continue;
    }
    for (const host of gateway.hosts) {
      const id = hostId(host.key);
      if (state.hostFilter !== null && state.hostFilter !== id) continue;
      const daemon = state.daemons[id];
      const reported = host.status.state === "error" ? host.status : null;
      const failed = daemon?.kind === "failed" && !daemon.gateway ? daemon : null;
      if (daemon?.kind === "connected" || (!reported && !failed)) continue;
      errors.push({
        key: id,
        title: hostLongLabel(state.gateways, host.key),
        phase: reported?.phase ?? "connect",
        message: reported?.message ?? failed?.message ?? "",
        retry: () => void retryDaemon(id),
      });
    }
  }
  return errors;
}

/** The host filter under the sidebar header, with error boxes below it. */
export function HostFilter() {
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
  const errors = useStore((s) =>
    hostErrors(s)
      .map((error) => error.key)
      .join("\n"),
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
          state: states[id] ?? "unknown",
          planes: counts[id] ?? 0,
          behind: updates[id] ?? undefined,
        };
      }),
    }),
  );
  return (
    <Filter
      gateways={shown}
      selected={filter}
      onSelect={setHostFilter}
      errors={errors !== "" && errors.split("\n").map((key) => <ErrorBox key={key} id={key} />)}
    />
  );
}

/** `value` for every host, by id. */
function perHost<T>(state: State, value: (id: string) => T): Record<string, T> {
  return Object.fromEntries(
    allHosts(state.gateways).map(({ host }) => [hostId(host.key), value(hostId(host.key))]),
  );
}

function ErrorBox({ id }: { id: string }) {
  const error = useStore(
    useShallow((s) => {
      const found = hostErrors(s).find((e) => e.key === id);
      return found ? { title: found.title, phase: found.phase, message: found.message } : null;
    }),
  );
  if (!error) return null;
  const retry = () =>
    hostErrors(useStore.getState())
      .find((e) => e.key === id)
      ?.retry();
  return <HostErrorBox {...error} onRetry={retry} />;
}
