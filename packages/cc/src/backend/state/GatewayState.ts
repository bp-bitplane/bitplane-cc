import type { GatewayHelloResult, GatewayHost, GatewayHosts } from "@bitplane/protocol/schema";
import { Context, Effect, Layer, Ref, Schema, Stream, SubscriptionRef } from "effect";
import { type GatewayClient, makeGatewayClient } from "../clients/GatewayClient";
import { ConnectionLost } from "../clients/RpcClient";
import type { CallError } from "../clients/rpcMethods";
import { makeBackoff } from "./backoff";

export type GatewayStateData = {
  hosts: readonly GatewayHost[] | undefined;
  // Why the last connection failed or dropped; cleared once the hosts load again.
  error: string | undefined;
  // The last connection's `gateway.hello` reply; kept while it reconnects.
  hello: GatewayHelloResult | undefined;
  // The gateway's config holds changes it doesn't use yet; undefined from a gateway that can't save changes.
  pendingRestart?: boolean;
};

// The gateway isn't connected right now.
export class GatewayNotConnected extends Schema.TaggedError<GatewayNotConnected>()(
  "GatewayNotConnected",
  {},
) {}

export class GatewayState extends Context.Service<
  GatewayState,
  {
    ref: SubscriptionRef.SubscriptionRef<GatewayStateData>;
    // Restarts a gateway-run host's daemon, or with `update` starts the gateway's daemon
    // version instead; its status follows in `ref`.
    restartHost: (
      hostId: string,
      update?: boolean,
    ) => Effect.Effect<void, CallError | GatewayNotConnected>;
    // Saves a host's icon to the gateway's config, for its next start; null removes it.
    setIcon: (
      hostId: string,
      icon: string | null,
    ) => Effect.Effect<void, CallError | GatewayNotConnected>;
    // Ends the wait before the next reconnect, and the backoff with it.
    retryNow: Effect.Effect<void>;
  }
>()("bitplane/GatewayState") {}

export const DefaultGatewayState = Layer.effect(
  GatewayState,
  Effect.gen(function* () {
    const ref = yield* SubscriptionRef.make<GatewayStateData>({
      hosts: undefined,
      error: undefined,
      hello: undefined,
    });
    const updateHosts = ({ hosts, pendingRestart }: GatewayHosts) =>
      SubscriptionRef.update(ref, (s) => ({
        ...s,
        hosts,
        error: undefined,
        pendingRestart: pendingRestart ?? undefined,
      }));

    // The current connection's client, for calls.
    const client = yield* Ref.make<GatewayClient | undefined>(undefined);

    // Counts failures and drops since the hosts last loaded.
    const backoff = yield* makeBackoff;

    // One pass per connection; its scope closes the connection when the pass ends.
    const pass = Effect.scoped(
      Effect.gen(function* () {
        const gateway = yield* makeGatewayClient;
        yield* Ref.set(client, gateway);
        yield* SubscriptionRef.update(ref, (s) => ({ ...s, hello: gateway.hello }));
        yield* Effect.addFinalizer(() => Ref.set(client, undefined));

        // Subscribed before the watch, so no change after its reply is missed.
        const changes = yield* gateway.hosts.changed;

        yield* updateHosts(yield* gateway.hosts.watch);
        yield* backoff.reset;

        // Ends when the connection closes.
        yield* Stream.runForEach(changes, updateHosts);
        return yield* new ConnectionLost();
      }),
    );

    yield* Effect.forkScoped(
      Effect.forever(
        Effect.gen(function* () {
          yield* pass.pipe(
            Effect.catch((error) =>
              Effect.andThen(
                SubscriptionRef.update(ref, (s) => ({ ...s, error: describe(error) })),
                Effect.logWarning("Gateway connection failed", error),
              ),
            ),
          );
          yield* backoff.wait;
        }),
      ),
    );

    const connected = <A, E>(call: (gateway: GatewayClient) => Effect.Effect<A, E>) =>
      Effect.gen(function* () {
        const gateway = yield* Ref.get(client);
        if (gateway === undefined) return yield* new GatewayNotConnected();
        return yield* call(gateway);
      });

    return {
      ref,
      restartHost: (hostId, update) =>
        connected((gateway) =>
          gateway.hosts.restart(update ? { id: hostId, update } : { id: hostId }),
        ),
      setIcon: (hostId, icon) =>
        connected((gateway) => gateway.hosts.setIcon({ id: hostId, icon })),
      retryNow: backoff.retryNow,
    };
  }),
);

const describe = (error: { readonly _tag: string; readonly message?: string }) =>
  error._tag === "ConnectionLost" ? "the connection closed" : error.message || error._tag;
