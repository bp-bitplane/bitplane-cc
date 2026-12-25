import type { HostError, HostState } from "@bitplane/ui/patterns";
import { Cause, type SubscriptionRef } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { GatewayState } from "../effect/GatewayState";

export type GatewayView =
  | { readonly kind: "connecting" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "connected"; readonly hosts: readonly HostView[] };

export interface HostView {
  readonly id: string;
  readonly icon: string;
  readonly state: HostState;
  readonly error?: HostError;
}

export type GatewayStateData =
  GatewayState["Service"]["ref"] extends SubscriptionRef.SubscriptionRef<infer A> ? A : never;

export function gatewayView<E>(result: AsyncResult.AsyncResult<GatewayStateData, E>): GatewayView {
  return AsyncResult.match(result, {
    onInitial: () => ({ kind: "connecting" }),
    onFailure: (failure) => ({ kind: "failed", message: Cause.pretty(failure.cause) }),
    onSuccess: ({ value }) =>
      value === undefined
        ? { kind: "connecting" }
        : { kind: "connected", hosts: value.hosts.map(hostView) },
  });
}

// The state types a host as `{ id }`; the gateway's `GatewayHost` carries the rest.
interface WireHost {
  readonly id: string;
  readonly transport?: string;
  readonly icon?: string | null;
  readonly status?: { readonly state?: string; readonly phase?: string; readonly message?: string };
}

const KNOWN_STATES: readonly HostState[] = [
  "idle",
  "ready",
  "connecting",
  "restarting",
  "error",
  "unknown",
];

function hostView(host: WireHost): HostView {
  const state = KNOWN_STATES.find((known) => known === host.status?.state) ?? "unknown";
  return {
    id: host.id,
    icon: host.icon || (host.transport === "local" ? "laptop" : "server"),
    state,
    error:
      state === "error"
        ? { phase: host.status?.phase ?? "error", message: host.status?.message ?? "" }
        : undefined,
  };
}
