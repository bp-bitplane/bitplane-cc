import { decodeFrame, encodeFrame, type Frame } from "@bitplane/protocol";
import { ErrorData, Notification, Response } from "@bitplane/protocol/schema";
import { Context, Deferred, Effect, PubSub, Result, Schema, type Scope, Stream } from "effect";
import { Socket } from "effect/socket";
import { GatewayEndpoint, GatewayUnavailable, webSocketUrl } from "../GatewayEndpoint";

export class RpcClient extends Context.Service<
  RpcClient,
  {
    closed: Deferred.Deferred<Result.Result<never, ConnectionLost>, never>;
    call: (method: string, params?: unknown) => Effect.Effect<unknown, RpcError | ConnectionLost>;
    // The notifications that arrive from now on; the stream ends when the connection closes.
    notifications: Effect.Effect<Stream.Stream<Notification>, never, Scope.Scope>;
    // A JSON-RPC notification: no id, no reply.
    notify: (method: string, params?: unknown) => Effect.Effect<void, ConnectionLost>;
    // A binary frame, such as INPUT.
    send: (frame: Frame) => Effect.Effect<void, ConnectionLost>;
    // The binary frames that arrive from now on; the stream ends when the connection closes.
    frames: Effect.Effect<Stream.Stream<Frame>, never, Scope.Scope>;
  }
>()("bitplane/RpcClient") {}

// The server answered with a JSON-RPC error.
export class RpcError extends Schema.TaggedError<RpcError>()("RpcError", {
  code: Schema.Number,
  message: Schema.String,
  data: Schema.NullOr(ErrorData),
}) {}

// The connection closed before a reply arrived.
export class ConnectionLost extends Schema.TaggedError<ConnectionLost>()("ConnectionLost", {}) {}

// Longer than a slow start of the desktop's gateway, which may first wait for another cc's start.
const READY_TIMEOUT = "30 seconds";

// A connection to `path` on the gateway, such as `/ws` or `/ws/hosts/<id>`.
export const makeRpcClient = (path: string) =>
  Effect.gen(function* () {
    const gateway = yield* GatewayEndpoint;
    yield* gateway.ready.pipe(
      Effect.timeoutOrElse({
        duration: READY_TIMEOUT,
        orElse: () =>
          new GatewayUnavailable({ message: `the gateway wasn't ready after ${READY_TIMEOUT}` }),
      }),
    );

    const closed = yield* Deferred.make<Result.Result<never, ConnectionLost>, never>();

    const socket = yield* Socket.makeWebSocket(webSocketUrl(gateway.url, path));

    const { pull } = yield* socket.reader;
    const { write } = yield* socket.writer;

    let id = 1;

    const pending = new Map<number, Deferred.Deferred<unknown, RpcError | ConnectionLost>>();

    const notifications = yield* PubSub.unbounded<Notification>();
    yield* Effect.addFinalizer(() => PubSub.shutdown(notifications));

    const frames = yield* PubSub.unbounded<Frame>();
    yield* Effect.addFinalizer(() => PubSub.shutdown(frames));

    yield* Effect.forkScoped(
      Effect.gen(function* () {
        yield* Deferred.await(closed);

        yield* Effect.forEach(pending.values(), (v) => Deferred.fail(v, new ConnectionLost()));

        pending.clear();

        yield* PubSub.shutdown(notifications);
        yield* PubSub.shutdown(frames);
      }),
    );

    yield* Effect.forkScoped(
      Effect.forever(
        Effect.gen(function* () {
          const result = yield* Effect.result(pull);

          if (Result.isFailure(result)) {
            yield* Deferred.succeed(closed, Result.fail(new ConnectionLost()));
            return yield* new ConnectionLost();
          }

          for (const raw of result.success) {
            if (typeof raw !== "string") {
              const frame = Result.try(() => decodeFrame(raw));
              if (Result.isFailure(frame)) {
                yield* Effect.logWarning("Not a frame", frame.failure);
              } else {
                yield* PubSub.publish(frames, frame.success);
              }
              continue;
            }

            const decoded = decodeMessage(raw);

            if (Result.isFailure(decoded)) {
              yield* Effect.logWarning("Not a JSON-RPC message", decoded.failure.message);
              continue;
            }

            const message = decoded.success;

            if ("method" in message) {
              yield* PubSub.publish(notifications, message);
              continue;
            }

            const callId = typeof message.id === "number" ? message.id : undefined;
            const def = callId === undefined ? undefined : pending.get(callId);

            if (callId === undefined || !def) {
              yield* Effect.logWarning("Unknown invocation id");
              continue;
            }

            pending.delete(callId);

            if ("error" in message) {
              yield* Deferred.fail(def, new RpcError(message.error));
            } else {
              yield* Deferred.succeed(def, message.result);
            }
          }
        }),
      ),
    );

    // Writes `data` unless the connection is closed; a failed write closes it.
    const writeOrLose = (data: string | Uint8Array) =>
      Effect.gen(function* () {
        if (yield* Deferred.isDone(closed)) {
          return yield* new ConnectionLost();
        }
        yield* write(data).pipe(
          Effect.catch(() =>
            Effect.andThen(
              Deferred.succeed(closed, Result.fail(new ConnectionLost())),
              Effect.fail(new ConnectionLost()),
            ),
          ),
        );
      });

    return RpcClient.of({
      closed,
      notify: (method: string, params?: unknown) =>
        writeOrLose(JSON.stringify({ jsonrpc: "2.0", method, params })),
      send: (frame: Frame) => writeOrLose(encodeFrame(frame)),
      frames: PubSub.subscribe(frames).pipe(Effect.map(Stream.fromSubscription)),
      call: (method: string, params: unknown) =>
        Effect.gen(function* () {
          if (yield* Deferred.isDone(closed)) {
            return yield* new ConnectionLost();
          }

          const callId = id++;

          const def = yield* Deferred.make<unknown, RpcError | ConnectionLost>();

          pending.set(callId, def);

          yield* write(
            JSON.stringify({
              jsonrpc: "2.0",
              id: callId,
              method,
              params,
            }),
          ).pipe(Effect.catch(() => Deferred.succeed(closed, Result.fail(new ConnectionLost()))));

          return yield* Deferred.await(def);
        }),
      notifications: PubSub.subscribe(notifications).pipe(Effect.map(Stream.fromSubscription)),
    });
  });

// A reply to a call, or a notification.
const decodeMessage = Schema.decodeUnknownResult(
  Schema.fromJsonString(Schema.Union([Response, Notification])),
);
