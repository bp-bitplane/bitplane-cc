import { Empty } from "@bitplane/protocol/schema";
import { Effect, Option, Schema, type Scope, Stream } from "effect";
import { type ConnectionLost, type RpcClient, RpcError } from "./RpcClient";

// A reply or event did not decode as the protocol's type for it.
export class BadReply extends Schema.TaggedError<BadReply>()("BadReply", {
  method: Schema.String,
  message: Schema.String,
}) {}

export type CallError = RpcError | ConnectionLost | BadReply;

// The protocol errors a screen tells apart; any other code stays an RpcError.
const ProtocolErrorFields = { message: Schema.String, detail: Schema.Unknown };

// `detail.session` is the session the agent is live in.
export class AgentLive extends Schema.TaggedError<AgentLive>()("AgentLive", ProtocolErrorFields) {}

export class NotFound extends Schema.TaggedError<NotFound>()("NotFound", ProtocolErrorFields) {}

export class PlaneExists extends Schema.TaggedError<PlaneExists>()(
  "PlaneExists",
  ProtocolErrorFields,
) {}

// `detail` is bp's error envelope.
export class BpRefused extends Schema.TaggedError<BpRefused>()("BpRefused", ProtocolErrorFields) {}

export class RootGone extends Schema.TaggedError<RootGone>()("RootGone", ProtocolErrorFields) {}

export class UnknownSession extends Schema.TaggedError<UnknownSession>()(
  "UnknownSession",
  ProtocolErrorFields,
) {}

export class UnknownAttachment extends Schema.TaggedError<UnknownAttachment>()(
  "UnknownAttachment",
  ProtocolErrorFields,
) {}

// The file changed since the revision the client read; nothing was written.
export class SettingsChanged extends Schema.TaggedError<SettingsChanged>()(
  "SettingsChanged",
  ProtocolErrorFields,
) {}

// `detail.op` is the index of the op that can't apply; without it the file is already unloadable.
export class SettingsInvalid extends Schema.TaggedError<SettingsInvalid>()(
  "SettingsInvalid",
  ProtocolErrorFields,
) {}

const protocolErrors = {
  AGENT_LIVE: AgentLive,
  NOT_FOUND: NotFound,
  PLANE_EXISTS: PlaneExists,
  BP_REFUSED: BpRefused,
  ROOT_GONE: RootGone,
  UNKNOWN_SESSION: UnknownSession,
  UNKNOWN_ATTACHMENT: UnknownAttachment,
  SETTINGS_CHANGED: SettingsChanged,
  SETTINGS_INVALID: SettingsInvalid,
};

type ProtocolErrorCode = keyof typeof protocolErrors;

type ProtocolError<C extends ProtocolErrorCode> = InstanceType<(typeof protocolErrors)[C]>;

// Turns an RpcError with one of `codes` into its tagged error.
export const tagErrors =
  <const C extends ReadonlyArray<ProtocolErrorCode>>(...codes: C) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | ProtocolError<C[number]>, R> =>
    Effect.mapError(effect, (error) => {
      if (!(error instanceof RpcError) || !error.data) return error;
      const { code, detail } = error.data;
      if (!(codes as ReadonlyArray<string>).includes(code)) return error;
      const Tagged = protocolErrors[code as C[number]];
      return new Tagged({ message: error.message, detail }) as ProtocolError<C[number]>;
    });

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
