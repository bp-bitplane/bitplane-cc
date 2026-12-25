import type { GatewayHosts } from "@bitplane/protocol/schema";
import { Context, Effect, Layer, Ref, Stream, SubscriptionRef } from "effect";
import { makeGatewayClient } from "../clients/GatewayClient";
import { backoffDelay } from "./backoff";

type GatewayStateData = GatewayHosts | undefined;

export class GatewayState extends Context.Service<
  GatewayState,
  { ref: SubscriptionRef.SubscriptionRef<GatewayStateData> }
>()("bitplane/GatewayState") {}

export const DefaultGatewayState = Layer.effect(
  GatewayState,
  Effect.gen(function* () {
    const ref = yield* SubscriptionRef.make<GatewayStateData>(undefined);

    // Failures and drops since the hosts last loaded.
    const attempts = yield* Ref.make(0);

    // One pass per connection; its scope closes the connection when the pass ends.
    const pass = Effect.scoped(
      Effect.gen(function* () {
        const gateway = yield* makeGatewayClient;

        // Subscribed before the watch, so no change after its reply is missed.
        const changes = yield* gateway.hosts.changed;

        yield* SubscriptionRef.set(ref, yield* gateway.hosts.watch);
        yield* Ref.set(attempts, 0);

        // Ends when the connection closes.
        yield* Stream.runForEach(changes, (hosts) => SubscriptionRef.set(ref, hosts));
      }),
    );

    yield* Effect.forkScoped(
      Effect.forever(
        Effect.gen(function* () {
          yield* pass.pipe(
            Effect.catch((error) => Effect.logWarning("Gateway connection failed", error)),
          );
          const attempt = yield* Ref.getAndUpdate(attempts, (n) => n + 1);
          yield* Effect.sleep(yield* backoffDelay(attempt));
        }),
      ),
    );

    return {
      ref,
    };
  }),
);
