import { MIN_PROTOCOL_VERSION, PROTOCOL_VERSION } from "@bitplane/protocol";
import {
  Empty,
  GatewayHelloResult,
  GatewayHosts,
  type GatewayHostsRestartParams,
  type GatewayHostsSetIconParams,
} from "@bitplane/protocol/schema";
import { type Deferred, Effect, Option, type Result, Schema, type Scope, Stream } from "effect";
import { type ConnectionLost, makeRpcClient, type RpcError } from "./RpcClient";

export interface GatewayClient {
  readonly hello: GatewayHelloResult;
  readonly closed: Deferred.Deferred<Result.Result<never, ConnectionLost>, never>;
  readonly hostsWatch: Effect.Effect<GatewayHosts, GatewayCallError>;
  // The hosts on every change from now on; the stream ends when the connection closes.
  readonly hostsChanged: Effect.Effect<Stream.Stream<GatewayHosts>, never, Scope.Scope>;
  readonly hostsRestart: (
    params: (typeof GatewayHostsRestartParams)["Encoded"],
  ) => Effect.Effect<void, GatewayCallError>;
  readonly hostsSetIcon: (
    params: (typeof GatewayHostsSetIconParams)["Encoded"],
  ) => Effect.Effect<void, GatewayCallError>;
  readonly shutdown: Effect.Effect<void, GatewayCallError>;
}

// The gateway's reply did not decode as the protocol's type for it.
export class BadReply extends Schema.TaggedError<BadReply>()("BadReply", {
  method: Schema.String,
  message: Schema.String,
}) {}

export type GatewayCallError = RpcError | ConnectionLost | BadReply;

const CLIENT = { name: "bitplane-cc", version: "0.9.0" };

// A connection to the gateway that has said hello; it closes with its scope.
export const makeGatewayClient = Effect.gen(function* () {
  const rpc = yield* makeRpcClient;

  const request =
    <A, I>(schema: Schema.Codec<A, I>, method: string) =>
    (params?: unknown): Effect.Effect<A, GatewayCallError> =>
      rpc.call(method, params).pipe(Effect.flatMap(decode(schema, method)));

  const hello = yield* request(
    GatewayHelloResult,
    "gateway.hello",
  )({
    protocolVersion: PROTOCOL_VERSION,
    minProtocolVersion: MIN_PROTOCOL_VERSION,
    client: CLIENT,
  });

  return {
    hello,
    closed: rpc.closed,
    hostsWatch: request(GatewayHosts, "gateway.hosts.watch")(),
    hostsChanged: rpc.notifications.pipe(
      Effect.map((notifications) =>
        notifications.pipe(
          Stream.filter((n) => n.method === "gateway.hosts.changed"),
          Stream.mapEffect((n) =>
            decode(
              GatewayHosts,
              n.method,
            )(n.params).pipe(
              Effect.tapError((error) => Effect.logWarning("Dropped a bad event", error)),
              Effect.option,
            ),
          ),
          Stream.filter(Option.isSome),
          Stream.map((hosts) => hosts.value),
        ),
      ),
    ),
    hostsRestart: (params) => Effect.asVoid(request(Empty, "gateway.hosts.restart")(params)),
    hostsSetIcon: (params) => Effect.asVoid(request(Empty, "gateway.hosts.setIcon")(params)),
    shutdown: Effect.asVoid(request(Empty, "gateway.shutdown")()),
  } satisfies GatewayClient;
});

const decode =
  <A, I>(schema: Schema.Codec<A, I>, method: string) =>
  (value: unknown): Effect.Effect<A, BadReply> =>
    Schema.decodeUnknownEffect(schema)(value).pipe(
      Effect.mapError((error) => new BadReply({ method, message: error.message })),
    );
