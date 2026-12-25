import { Empty } from "@bitplane/protocol/schema";
import { Effect, Option, Schema, type Scope, Stream } from "effect";
import type { ConnectionLost, RpcClient, RpcError } from "./RpcClient";

// A reply or event did not decode as the protocol's type for it.
export class BadReply extends Schema.TaggedError<BadReply>()("BadReply", {
  method: Schema.String,
  message: Schema.String,
}) {}

export type CallError = RpcError | ConnectionLost | BadReply;

// What a method's params are written as: the schema's wire side.
export type Params<S extends Schema.Top> = S["Encoded"];

// Typed calls and events on one connection.
export const rpcMethods = (rpc: RpcClient["Service"]) => {
  const call = <A, I>(
    method: string,
    result: Schema.Codec<A, I>,
    params?: unknown,
  ): Effect.Effect<A, CallError> =>
    rpc.call(method, params).pipe(Effect.flatMap(decode(result, method)));

  return {
    call,

    // A call whose result is `{}`.
    callVoid: (method: string, params?: unknown): Effect.Effect<void, CallError> =>
      Effect.asVoid(call(method, Empty, params)),

    // The `method` events from now on; the stream ends when the connection
    // closes, and skips an event that doesn't decode.
    event: <A, I>(
      method: string,
      params: Schema.Codec<A, I>,
    ): Effect.Effect<Stream.Stream<A>, never, Scope.Scope> =>
      Effect.map(
        events(rpc, { [method]: params }),
        Stream.map((event) => event.params as A),
      ),

    // Like `event` for several methods in one stream, in the order they arrived.
    events: <const M extends EventSchemas>(methods: M) => events(rpc, methods),
  };
};

// Event schemas by method.
// biome-ignore lint/suspicious/noExplicitAny: a codec of any type and wire form
type EventSchemas = Record<string, Schema.Codec<any, any>>;

// One of the events of `M`, tagged with its method.
export type EventOf<M extends EventSchemas> = {
  [K in keyof M & string]: { readonly method: K; readonly params: M[K]["Type"] };
}[keyof M & string];

const events = <M extends EventSchemas>(
  rpc: RpcClient["Service"],
  methods: M,
): Effect.Effect<Stream.Stream<EventOf<M>>, never, Scope.Scope> =>
  Effect.map(rpc.notifications, (notifications) =>
    notifications.pipe(
      Stream.filter((n) => Object.hasOwn(methods, n.method)),
      Stream.mapEffect((n) =>
        decode(
          methods[n.method] as Schema.Codec<unknown, unknown>,
          n.method,
        )(n.params).pipe(
          Effect.map((params) => ({ method: n.method, params }) as EventOf<M>),
          Effect.tapError((error) => Effect.logWarning("Dropped a bad event", error)),
          Effect.option,
        ),
      ),
      Stream.filter(Option.isSome),
      Stream.map((value) => value.value),
    ),
  );

const decode =
  <A, I>(schema: Schema.Codec<A, I>, method: string) =>
  (value: unknown): Effect.Effect<A, BadReply> =>
    Schema.decodeUnknownEffect(schema)(value).pipe(
      Effect.mapError((error) => new BadReply({ method, message: error.message })),
    );
