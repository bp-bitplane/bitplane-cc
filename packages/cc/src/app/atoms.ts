import type { SessionOpenParams } from "@bitplane/protocol/schema";
import { Effect, Option, Stream, SubscriptionRef } from "effect";
import { AsyncResult, Atom } from "effect/reactivity";
import type { Params } from "../clients/rpcMethods";
import { NotConnected } from "../state/DaemonState";
import { DaemonStates } from "../state/DaemonStates";
import { GatewayState } from "../state/GatewayState";
import { makeAppLayer } from "./AppLayer";

const runtime = Atom.runtime(makeAppLayer());

export const gatewayStateAtom = runtime.subscriptionRef(
  GatewayState.use((state) => Effect.succeed(state.ref)),
);

// One atom per host, holding that host's daemon state once the host is listed.
export const daemonStateAtom = Atom.family((hostId: string) =>
  runtime.subscriptionRef(
    DaemonStates.use(({ state }) =>
      SubscriptionRef.changes(state).pipe(
        Stream.map((states) => states.get(hostId)),
        Stream.filter((daemon) => daemon !== undefined),
        Stream.runHead,
        Effect.map((daemon) => Option.getOrThrow(daemon).ref),
      ),
    ),
  ),
);

// The daemon state of every host the gateway lists, by host id.
export const daemonStatesAtom = Atom.make((get) => {
  const gateway = get(gatewayStateAtom);
  const hosts = AsyncResult.isSuccess(gateway) ? (gateway.value.hosts ?? []) : [];
  return new Map(hosts.map((host) => [host.id, get(daemonStateAtom(host.id))] as const));
});

// Opens a session on a host; the result holds the last attempt's outcome.
export const openSessionAtom = runtime.fn(
  ({ hostId, params }: { hostId: string; params: Params<typeof SessionOpenParams> }) =>
    DaemonStates.use(({ state }) =>
      Effect.gen(function* () {
        const daemon = (yield* SubscriptionRef.get(state)).get(hostId);
        if (daemon === undefined) return yield* new NotConnected({ hostId });
        return yield* daemon.openSession(params);
      }),
    ),
);
