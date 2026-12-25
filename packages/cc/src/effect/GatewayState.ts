import { Context, Deferred, Effect, Layer, SubscriptionRef } from "effect";
import { makeRpcClient } from "./RpcClient";

interface Host {
  id: string;
}

type GatewayStateData = { hosts: Host[] } | undefined;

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
        Effect.gen(function* () {
          const client = yield* makeRpcClient;

          yield* client.call("gateway.hello", {
            protocolVersion: 1,
            minProtocolVersion: 0,
            client: {
              name: "bitplane-cc",
              version: "0.9.0",
            },
          });

          const hosts = yield* client.call("gateway.hosts.watch");

          yield* SubscriptionRef.set(ref, hosts as GatewayStateData);

          yield* Deferred.await(client.closed);
        }),
      ),
    );

    return {
      ref,
    };
  }),
);
