import type { GatewayHost } from "@bitplane/protocol/schema";
import type { HostError, HostState } from "@bitplane/ui/patterns";
import { Cause, type SubscriptionRef } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { GatewayState } from "../state/GatewayState";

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
    onFailure: (failure) => ({
      kind: "failed",
      message: Cause.pretty(failure.cause),
    }),
    onSuccess: ({ value }) =>
      value.hosts === undefined
        ? { kind: "connecting" }
        : { kind: "connected", hosts: value.hosts.map(hostView) },
  });
}

function hostView(host: GatewayHost): HostView {
  const { status } = host;
  console.log(host);
  return {
    id: host.id,
    icon: host.icon || (host.transport === "local" ? "laptop" : "server"),
    state: status.state,
    error: status.state === "error" ? { phase: status.phase, message: status.message } : undefined,
  };
}
