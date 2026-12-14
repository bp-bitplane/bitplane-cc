import { BehindMark } from "@bitplane/ui/patterns";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { GatewayView } from "../ipc";
import {
  allHosts,
  type HostState,
  hostColour,
  hostId,
  hostLabel,
  hostLongLabel,
  hostState,
  updateAvailable,
} from "../store/hosts";
import { retryDaemon, retryGateway, type State, setHostFilter, useStore } from "../store/store";
import styles from "./HostFilter.module.css";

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
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const filter = useStore((s) => s.hostFilter);
  const gateways = useStore((s) => s.gateways);
  const states = useStore(
    useShallow((s) =>
      Object.fromEntries(
        allHosts(s.gateways).map(({ host }) => [hostId(host.key), hostState(s, hostId(host.key))]),
      ),
    ),
  );
  const updates = useStore(
    useShallow((s) =>
      Object.fromEntries(
        allHosts(s.gateways).map(({ host }) => [
          hostId(host.key),
          updateAvailable(s, hostId(host.key)),
        ]),
      ),
    ),
  );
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

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const choose = (id: string | null) => {
    setHostFilter(id);
    setOpen(false);
  };
  const unreachable = unreachableCount(gateways, states);
  const chosen =
    filter !== null
      ? allHosts(gateways).find(({ host }) => hostId(host.key) === filter)
      : undefined;

  return (
    <div className={styles.filter} ref={ref}>
      <button
        type="button"
        className={styles.button}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Host filter"
        onClick={() => setOpen(!open)}
      >
        {chosen ? (
          <>
            <span
              className={styles.swatch}
              style={{ background: hostColour(gateways, filter ?? "") }}
            />
            <StatusDot state={states[filter ?? ""] ?? "unknown"} />
            <span className={styles.label} title={hostLongLabel(gateways, chosen.host.key)}>
              {hostLabel(gateways, chosen.host.key)}
            </span>
          </>
        ) : (
          <>
            <StatusDot state={overall(gateways, states)} />
            <span className={styles.label}>All hosts</span>
            {unreachable > 0 && <span className={styles.count}>{unreachable} unreachable</span>}
          </>
        )}
        <ChevronDown size={13} className={styles.chevron} />
      </button>
      {open && (
        <div className={styles.menu} role="listbox" aria-label="Hosts">
          <button
            type="button"
            role="option"
            aria-selected={filter === null}
            className={styles.item}
            onClick={() => choose(null)}
          >
            <StatusDot state={overall(gateways, states)} />
            <span className={styles.label}>All hosts</span>
          </button>
          {gateways.map((gateway) => (
            <div key={gateway.url}>
              <div className={styles.gateway}>
                {gateway.name} <span className={styles.url}>{gateway.url}</span>
              </div>
              {gateway.status.kind !== "connected" ? (
                <div className={styles.item} aria-disabled="true" data-disabled>
                  <StatusDot
                    state={gateway.status.kind === "failed" ? "unreachable" : "connecting"}
                  />
                  <span className={styles.label}>
                    {gateway.status.kind === "failed" ? "gateway unreachable" : "connecting…"}
                  </span>
                </div>
              ) : (
                gateway.hosts.map((host) => {
                  const id = hostId(host.key);
                  const state = states[id] ?? "unknown";
                  return (
                    <button
                      type="button"
                      role="option"
                      key={id}
                      aria-selected={filter === id}
                      className={styles.item}
                      title={hostLongLabel(gateways, host.key)}
                      onClick={() => choose(id)}
                    >
                      <span
                        className={styles.swatch}
                        style={{ background: hostColour(gateways, id) }}
                      />
                      <StatusDot state={state} />
                      <span className={styles.label}>{hostLabel(gateways, host.key)}</span>
                      {updates[id] && <BehindMark version={updates[id]} />}
                      <span className={styles.count}>
                        {state === "ready" ? (counts[id] ?? 0) : state}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ))}
        </div>
      )}
      {errors !== "" && (
        <div className={styles.errors}>
          {errors.split("\n").map((key) => (
            <ErrorBox key={key} id={key} />
          ))}
        </div>
      )}
    </div>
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
  return (
    <div className={styles.error} role="alert" aria-label={`${error.title} failed`}>
      <div className={styles.errorHead}>
        <b>{error.title}</b>
        <span className={styles.phase}>{error.phase}</span>
        <button type="button" className={styles.retry} onClick={retry}>
          Retry
        </button>
      </div>
      {error.message && <code className={styles.message}>{error.message}</code>}
    </div>
  );
}

export function StatusDot({ state }: { state: HostState }) {
  return <span className={styles.dot} data-state={state} role="img" aria-label={state} />;
}

function unreachableCount(gateways: GatewayView[], states: Record<string, HostState>): number {
  return gateways.reduce((count, gateway) => {
    if (gateway.status.kind === "failed") return count + 1;
    return count + gateway.hosts.filter((host) => states[hostId(host.key)] === "error").length;
  }, 0);
}

function overall(gateways: GatewayView[], states: Record<string, HostState>): HostState {
  const all = Object.values(states);
  if (gateways.some((g) => g.status.kind === "failed") || all.includes("error")) return "error";
  if (all.some((state) => state !== "ready")) return "connecting";
  return "ready";
}
