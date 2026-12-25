import { Context, Deferred, Effect, Result, Schema } from "effect";
import { Socket } from "effect/socket";
import { Config } from "./Config";

export class RpcClient extends Context.Service<
  RpcClient,
  {
    closed: Deferred.Deferred<Result.Result<never, ConnectionLost>, never>;
    call: (method: string, params?: unknown) => Effect.Effect<unknown, RpcError | ConnectionLost>;
  }
>()("bitplane/RpcClient") {}

// The server answered with a JSON-RPC error.
export class RpcError extends Schema.TaggedError<RpcError>()("RpcError", {
  code: Schema.Number,
  message: Schema.String,
  data: Schema.optional(Schema.Unknown),
}) {}

// The connection closed before a reply arrived.
export class ConnectionLost extends Schema.TaggedError<ConnectionLost>()("ConnectionLost", {}) {}

export const makeRpcClient = Effect.gen(function* () {
  const config = yield* Config;

  const closed = yield* Deferred.make<Result.Result<never, ConnectionLost>, never>();

  const socket = yield* Socket.makeWebSocket(`${config.gatewayUrl}/ws`);

  const { pull } = yield* socket.reader;
  const { write } = yield* socket.writer;

  let id = 1;

  const pending = new Map<number, Deferred.Deferred<unknown, RpcError | ConnectionLost>>();

  yield* Effect.forkScoped(
    Effect.gen(function* () {
      yield* Deferred.await(closed);

      yield* Effect.forEach(pending.values(), (v) => Deferred.fail(v, new ConnectionLost()));

      pending.clear();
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
            console.warn("Unsupported format");
            continue;
          }

          const parseResult = Result.try({
            try: () => JSON.parse(raw),
            catch: () => undefined,
          });

          if (
            Result.isFailure(parseResult) ||
            typeof parseResult.success !== "object" ||
            !parseResult.success
          ) {
            console.warn("Malformed JSON");
            continue;
          }

          const parsed = parseResult.success;

          if (!("id" in parsed)) {
            console.warn("Missing id");
            continue;
          }

          const def = pending.get(parsed.id);

          if (!def) {
            console.warn("Unknown invocation id");
            continue;
          }

          if ("result" in parsed) {
            yield* Deferred.succeed(def, parsed.result);
            pending.delete(parsed.id);
            continue;
          }

          if ("error" in parsed) {
            yield* Deferred.fail(
              def,
              new RpcError({
                code: parsed.error.code,
                message: parsed.error.message,
                data: parsed.error.data,
              }),
            );
            pending.delete(parsed.id);
            continue;
          }

          console.warn("Unrecognized format");
        }
      }),
    ),
  );

  return RpcClient.of({
    closed,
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
  });
});

// export const DefaultRpcClient = Layer.effect(RpcClient, Effect.gen());
