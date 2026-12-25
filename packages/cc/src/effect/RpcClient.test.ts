// @vitest-environment node
import {
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Result,
  type Scope,
  type Supervisor,
} from "effect";
import { Socket } from "effect/socket";
import { Config } from "./Config";
import { ConnectionLost, makeRpcClient, RpcError } from "./RpcClient";

it("matches replies to calls by id, in any order", async () => {
  const [first, second] = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      const first = yield* Effect.forkChild(client.call("one", { n: 1 }));
      const second = yield* Effect.forkChild(client.call("two", { n: 2 }));
      const one = yield* ws.request(0);
      const two = yield* ws.request(1);
      expect(one).toMatchObject({
        jsonrpc: "2.0",
        method: "one",
        params: { n: 1 },
      });
      expect(two).toMatchObject({
        jsonrpc: "2.0",
        method: "two",
        params: { n: 2 },
      });

      ws.receive({ jsonrpc: "2.0", id: two.id, result: "second" });
      ws.receive({ jsonrpc: "2.0", id: one.id, result: "first" });
      return [yield* Fiber.join(first), yield* Fiber.join(second)];
    }),
  );

  expect([first, second]).toEqual(["first", "second"]);
});

it("passes a falsy result through", async () => {
  const result = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      const call = yield* Effect.forkChild(client.call("nothing"));
      const request = yield* ws.request(0);
      ws.receive({ jsonrpc: "2.0", id: request.id, result: null });
      return yield* Fiber.join(call);
    }),
  );

  expect(result).toBeNull();
});

it("fails a call with the server's error reply", async () => {
  const error = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      const call = yield* Effect.forkChild(Effect.flip(client.call("no.such.method")));
      const request = yield* ws.request(0);
      ws.receive({
        jsonrpc: "2.0",
        id: request.id,
        error: { code: -32601, message: "method not found" },
      });
      return yield* Fiber.join(call);
    }),
  );

  expect(error).toBeInstanceOf(RpcError);
  expect(error).toMatchObject({ code: -32601, message: "method not found" });
});

it("skips what it can't use and keeps reading", async () => {
  const result = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      ws.receive({
        jsonrpc: "2.0",
        method: "gateway.hosts.changed",
        params: { hosts: [] },
      });
      ws.receive("{not json");
      ws.receive("null");
      ws.receive("42");
      ws.receive(new Uint8Array([1, 2, 3]));
      ws.receive({ jsonrpc: "2.0", id: 999, result: "nobody asked" });

      const call = yield* Effect.forkChild(client.call("still.there"));
      const request = yield* ws.request(0);
      ws.receive({ jsonrpc: "2.0", id: request.id, result: "yes" });
      return yield* Fiber.join(call);
    }),
  );

  expect(result).toBe("yes");
});

it("fails waiting calls and completes `closed` when the connection drops", async () => {
  const { call, closed } = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      const call = yield* Effect.forkChild(client.call("slow"));
      yield* ws.request(0);
      ws.drop();
      return { call: yield* Fiber.await(call), closed: yield* Deferred.await(client.closed) };
    }),
  );

  expect(failureOf(call)).toBeInstanceOf(ConnectionLost);
  expect(Result.isFailure(closed) && closed.failure).toBeInstanceOf(ConnectionLost);
});

it("fails a call made after the connection dropped, without sending it", async () => {
  const { exit, sent } = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      ws.drop();
      yield* Effect.exit(Deferred.await(client.closed));
      const exit = yield* Effect.exit(client.call("too.late").pipe(Effect.timeout("1 second")));
      return { exit, sent: ws.sent.length };
    }),
  );

  expect(failureOf(exit)).toBeInstanceOf(ConnectionLost);
  expect(sent).toBe(0);
});

it("stops its read loop once the connection drops", async () => {
  const running = new Set<Fiber.Fiber<unknown, unknown>>();
  const tracker: Supervisor.Supervisor = {
    onStart: (fiber) => running.add(fiber),
    onEnd: (fiber) => running.delete(fiber),
    onBlock: () => {},
    onUnblock: () => {},
  };
  const { before, after } = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* Effect.withSupervisor(connect, tracker);
      const before = running.size;
      ws.drop();
      yield* Effect.exit(Deferred.await(client.closed));
      yield* Effect.sleep("50 millis");
      return { before, after: running.size };
    }),
  );

  expect(before).toBeGreaterThan(0);
  expect(after).toBe(0);
});

it("closes the socket when its scope closes", async () => {
  const ws = await run(
    Effect.gen(function* () {
      const { ws } = yield* Effect.scoped(connect);
      return ws;
    }),
  );

  expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
});

/** An open WebSocket that records what is sent and lets a test play the server. */
class FakeWebSocket extends EventTarget {
  static readonly CLOSED = 3;
  static last: FakeWebSocket | undefined;
  readyState = 1;
  readonly sent: string[] = [];

  constructor(readonly url: string) {
    super();
    FakeWebSocket.last = this;
  }

  send(data: string) {
    this.sent.push(data);
  }

  close(code = 1000, reason = "") {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason, wasClean: true }));
  }

  /** The server hangs up. */
  drop() {
    this.close(1006, "gone");
  }

  receive(message: unknown) {
    const data =
      typeof message === "string" || message instanceof Uint8Array
        ? message
        : JSON.stringify(message);
    this.dispatchEvent(Object.assign(new Event("message"), { data }));
  }

  /** Waits until the `index`th request (from 0) was sent, and returns it parsed. */
  request(index: number): Effect.Effect<{ id: number; method: string; params?: unknown }> {
    const sent = this.sent;
    return Effect.gen(function* () {
      while (sent.length <= index) yield* Effect.sleep("1 millis");
      return JSON.parse(sent[index] ?? "");
    });
  }
}

const connect = Effect.gen(function* () {
  const client = yield* makeRpcClient;
  const ws = FakeWebSocket.last;
  if (!ws) throw new Error("no WebSocket was opened");
  return { client, ws };
});

const fakeSocket = Layer.mergeAll(
  Layer.succeed(Config, { gatewayUrl: "ws://gateway.test" }),
  Layer.succeed(
    Socket.WebSocketConstructor,
    (url) => new FakeWebSocket(url) as unknown as Socket.WebSocketLike,
  ),
);

function run<A, E>(
  effect: Effect.Effect<A, E, Scope.Scope | Config | Socket.WebSocketConstructor>,
): Promise<A> {
  return Effect.runPromise(
    effect.pipe(Effect.scoped, Effect.provide(fakeSocket), Effect.timeout("2 seconds")),
  );
}

function failureOf<A, E>(exit: Exit.Exit<A, E>): E | undefined {
  return Option.getOrUndefined(Exit.findErrorOption(exit));
}
