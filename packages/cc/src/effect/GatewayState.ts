import type { GatewayHosts } from "@bitplane/protocol/schema";
import { Context, Effect, Layer, Stream, SubscriptionRef } from "effect";
import { makeGatewayClient } from "./GatewayClient";

type GatewayStateData = GatewayHosts | undefined;

export class GatewayState extends Context.Service<
  GatewayState,
  { ref: SubscriptionRef.SubscriptionRef<GatewayStateData> }
>()("bitplane/GatewayState") {}

export const DefaultGatewayState = Layer.effect(
  GatewayState,
  Effect.gen(function* () {
    const ref = yield* SubscriptionRef.make<GatewayStateData>(undefined);

    yield* Effect.forkScoped(
      Effect.forever(
        // One pass per connection; its scope closes the connection when the pass ends.
        Effect.scoped(
          Effect.gen(function* () {
            const gateway = yield* makeGatewayClient;

            // Subscribed before the watch, so no change after its reply is missed.
            const changes = yield* gateway.hostsChanged;

            yield* SubscriptionRef.set(ref, yield* gateway.hostsWatch);

            // Ends when the connection closes.
            yield* Stream.runForEach(changes, (hosts) => SubscriptionRef.set(ref, hosts));
          }),
        ),
      ),
    );

    return {
      ref,
    };
  }),
);
