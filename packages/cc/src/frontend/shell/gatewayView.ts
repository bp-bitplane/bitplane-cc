import type { GatewayHost } from "@bitplane/protocol/schema";
import type { HostError, HostState } from "@bitplane/ui/patterns";
import { Cause } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { GatewayStateData } from "../../backend/state/GatewayState";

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

export function gatewayView<E>(result: AsyncResult.AsyncResult<GatewayStateData, E>): GatewayView {
  return AsyncResult.match(result, {
    onInitial: () => ({ kind: "connecting" }),
    onFailure: (failure) => ({
      kind: "failed",
      message: Cause.pretty(failure.cause),
    }),
    onSuccess: ({ value }) =>
      value.hosts !== undefined
        ? { kind: "connected", hosts: value.hosts.map(hostView) }
        : value.error !== undefined
          ? { kind: "failed", message: value.error }
          : { kind: "connecting" },
  });
}

export function hostView(host: GatewayHost): HostView {
  const { status } = host;
  return {
    id: host.id,
    icon: host.icon || defaultIcon(host),
    state: status.state,
    error: status.state === "error" ? { phase: status.phase, message: status.message } : undefined,
  };
}

export function defaultIcon(host: GatewayHost | undefined): string {
  return host?.transport === "local" ? "laptop" : "server";
}
