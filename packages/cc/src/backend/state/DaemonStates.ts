import { Context, Effect, Exit, Layer, Scope, Stream, SubscriptionRef } from "effect";
import { type DaemonState, makeDaemonState } from "./DaemonState";
import { GatewayState } from "./GatewayState";

export class DaemonStates extends Context.Service<
  DaemonStates,
  {
    readonly state: SubscriptionRef.SubscriptionRef<ReadonlyMap<string, DaemonState>>;
  }
>()("bitplane/DaemonStates") {}

export const DefaultDaemonStates = Layer.effect(
  DaemonStates,
  Effect.gen(function* () {
    const gateway = yield* GatewayState;
    const layerScope = yield* Effect.scope;
    const running = new Map<string, { state: DaemonState; scope: Scope.Closeable }>();
    const state = yield* SubscriptionRef.make<ReadonlyMap<string, DaemonState>>(new Map());

    const reconcile = (ids: readonly string[]) =>
      Effect.gen(function* () {
        for (const id of ids)
          if (!running.has(id)) {
            const scope = yield* Scope.fork(layerScope); // a child scope per host
            running.set(id, {
              scope,
              state: yield* Scope.provide(makeDaemonState(id), scope),
            });
          }
        for (const [id, host] of running)
          if (!ids.includes(id)) {
            yield* Scope.close(host.scope, Exit.void); // stops its loop, closes its socket
            running.delete(id);
          }
        yield* SubscriptionRef.set(state, new Map([...running].map(([id, h]) => [id, h.state])));
      });

    yield* SubscriptionRef.changes(gateway.ref).pipe(
      Stream.map((data) => data.hosts?.map((h) => h.id)),
      // A gateway that isn't connected keeps its hosts, shown stale.
      Stream.filter((ids) => ids !== undefined),
      Stream.runForEach(reconcile),
      Effect.forkScoped,
    );
    return {
      state,
    };
  }),
);
