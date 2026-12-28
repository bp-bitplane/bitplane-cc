// @vitest-environment node

import { encodeFrame } from "@bitplane/protocol";
import { Deferred, Effect, Fiber, Result, Stream, type Supervisor } from "effect";
import { FakeWebSocket, failureOf, run } from "../../test/fakeWebSocket";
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

it("decodes the protocol part of an error reply", async () => {
  const error = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      const call = yield* Effect.forkChild(Effect.flip(client.call("session.attach")));
      const request = yield* ws.request(0);
      ws.receive({
        jsonrpc: "2.0",
        id: request.id,
        error: { code: -32000, message: "no such session", data: { code: "UNKNOWN_SESSION" } },
      });
      return yield* Fiber.join(call);
    }),
  );

  expect(error).toMatchObject({ code: -32000, data: { code: "UNKNOWN_SESSION" } });
});

it("delivers notifications to every subscriber, in order", async () => {
  const [first, second] = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      const first = yield* client.notifications;
      const second = yield* client.notifications;
      ws.receive({ jsonrpc: "2.0", method: "one", params: { n: 1 } });
      ws.receive({ jsonrpc: "2.0", method: "two" });
      const take = (stream: typeof first) => Stream.runCollect(Stream.take(stream, 2));
      return [yield* take(first), yield* take(second)];
    }),
  );

  const expected = [
    { jsonrpc: "2.0", method: "one", params: { n: 1 } },
    { jsonrpc: "2.0", method: "two", params: null },
  ];
  expect(first).toEqual(expected);
  expect(second).toEqual(expected);
});

it("delivers only notifications that arrive after subscribing", async () => {
  const method = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      ws.receive({ jsonrpc: "2.0", method: "before" });
      yield* Effect.sleep("10 millis"); // the read loop handles it
      const notifications = yield* client.notifications;
      ws.receive({ jsonrpc: "2.0", method: "after" });
      const [first] = yield* Stream.runCollect(Stream.take(notifications, 1));
      return first?.method;
    }),
  );

  expect(method).toBe("after");
});

it("ends notification streams when the connection drops", async () => {
  const received = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      const notifications = yield* client.notifications;
      ws.receive({ jsonrpc: "2.0", method: "last" });
      ws.drop();
      return yield* Stream.runCollect(notifications);
    }),
  );

  expect(received.map((n) => n.method)).toEqual(["last"]);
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

const connect = Effect.gen(function* () {
  const client = yield* makeRpcClient("/ws");
  const ws = FakeWebSocket.last;
  if (!ws) throw new Error("no WebSocket was opened");
  return { client, ws };
});

it("streams binary frames, skipping one that doesn't decode", async () => {
  const frames = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      const stream = yield* client.frames;
      const taken = yield* Effect.forkChild(Stream.runCollect(Stream.take(stream, 2)));
      yield* Effect.yieldNow;
      ws.receive(encodeFrame({ kind: "snapshot", attachment: 7, offset: 0, data: bytes("hi") }));
      ws.receive(new Uint8Array([0x09]));
      ws.receive(encodeFrame({ kind: "output", attachment: 7, offset: 2, data: bytes("!") }));
      return yield* Fiber.join(taken);
    }),
  );

  expect(Array.from(frames)).toEqual([
    { kind: "snapshot", attachment: 7, offset: 0, data: bytes("hi") },
    { kind: "output", attachment: 7, offset: 2, data: bytes("!") },
  ]);
});

it("sends a notification without an id", async () => {
  const sent = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      yield* client.notify("session.attachment.ack", { attachment: 7, bytes: 3 });
      return yield* ws.request(0);
    }),
  );

  expect(sent).toEqual({
    jsonrpc: "2.0",
    method: "session.attachment.ack",
    params: { attachment: 7, bytes: 3 },
  });
});

it("sends a frame as a binary message", async () => {
  const sent = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      yield* client.send({ kind: "input", attachment: 7, data: bytes("ls\r") });
      return ws.sentBinary;
    }),
  );

  expect(sent).toEqual([new Uint8Array([0x03, 0, 0, 0, 7, ...bytes("ls\r")])]);
});

it("fails a notification or frame sent after the connection dropped", async () => {
  const { notify, send } = await run(
    Effect.gen(function* () {
      const { client, ws } = yield* connect;
      ws.drop();
      yield* Effect.exit(Deferred.await(client.closed));
      return {
        notify: yield* Effect.exit(client.notify("too.late")),
        send: yield* Effect.exit(client.send({ kind: "input", attachment: 1, data: bytes("x") })),
      };
    }),
  );

  expect(failureOf(notify)).toBeInstanceOf(ConnectionLost);
  expect(failureOf(send)).toBeInstanceOf(ConnectionLost);
});

const bytes = (text: string) => new TextEncoder().encode(text);
