// @vitest-environment node
import { Effect, Fiber, Stream } from "effect";
import { FakeWebSocket, failureOf, run } from "../test/fakeWebSocket";
import { makeDaemonClient } from "./DaemonClient";
import { RpcError } from "./RpcClient";
import { BadReply } from "./rpcMethods";

const HELLO = {
  protocolVersion: 1,
  daemon: { name: "bitplane-sessiond", version: "0.1.0", instance: "d-1" },
  capabilities: [{ module: "session", available: true }],
};

const SESSION = {
  id: "s1",
  root: "/work",
  attachments: 0,
  seq: 1,
  size: { cols: 80, rows: 24 },
  status: { state: "running" },
};

it("connects to the host's daemon and says hello", async () => {
  const { url, request, daemon } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box one");
      return { url: ws.url, request: yield* ws.request(0), daemon };
    }),
  );

  expect(url).toBe("ws://gateway.test/ws/hosts/box%20one");
  expect(request).toMatchObject({
    method: "hello",
    params: { protocolVersion: 1, minProtocolVersion: 1, client: { name: "bitplane-cc" } },
  });
  expect(daemon.hello).toMatchObject({
    daemon: { name: "bitplane-sessiond", build: null },
    capabilities: [{ module: "session", available: true, reason: null }],
    settings: { warnings: 0 },
  });
});

it("fails to connect when the daemon refuses the hello", async () => {
  const exit = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const client = yield* Effect.forkChild(makeDaemonClient("box"));
      const ws = yield* FakeWebSocket.next(opened);
      yield* ws.replyError(0, {
        code: -32000,
        message: "no common protocol version",
        data: { code: "VERSION_MISMATCH" },
      });
      return yield* Fiber.await(client);
    }),
  );

  expect(failureOf(exit)).toBeInstanceOf(RpcError);
  expect(failureOf(exit)).toMatchObject({ data: { code: "VERSION_MISMATCH" } });
});

it("opens a session and decodes the daemon's reply", async () => {
  const { request, session } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const open = yield* Effect.forkChild(daemon.session.open({ root: "/work" }));
      const request = yield* ws.reply(1, { session: SESSION });
      return { request, session: yield* Fiber.join(open) };
    }),
  );

  expect(request).toMatchObject({ method: "session.open", params: { root: "/work" } });
  expect(session.session).toMatchObject({ id: "s1", name: null, lastActiveAt: 0 });
});

it("returns nothing from a call whose reply is empty", async () => {
  const { request, result } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const close = yield* Effect.forkChild(daemon.session.close({ session: "s1" }));
      const request = yield* ws.reply(1, {});
      return { request, result: yield* Fiber.join(close) };
    }),
  );

  expect(request).toMatchObject({ method: "session.close", params: { session: "s1" } });
  expect(result).toBeUndefined();
});

it("fails a call whose reply doesn't decode", async () => {
  const error = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const list = yield* Effect.forkChild(Effect.flip(daemon.session.list));
      yield* ws.reply(1, { sessions: [{ id: "s1" }] });
      return yield* Fiber.join(list);
    }),
  );

  expect(error).toBeInstanceOf(BadReply);
  expect(error).toMatchObject({ method: "session.list" });
});

it("streams one kind of event, decoded", async () => {
  const changes = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const changes = yield* daemon.session.changed;
      ws.receive({ jsonrpc: "2.0", method: "session.removed", params: { session: "s0" } });
      ws.receive({ jsonrpc: "2.0", method: "session.changed", params: { session: SESSION } });
      ws.drop();
      return yield* Stream.runCollect(changes);
    }),
  );

  expect(changes).toHaveLength(1);
  expect(changes[0]?.session).toMatchObject({ id: "s1", status: { state: "running" } });
});

// A client of `hostId`'s daemon whose hello the fake daemon answered.
const connect = (hostId: string) =>
  Effect.gen(function* () {
    const opened = FakeWebSocket.opened.length;
    const client = yield* Effect.forkChild(makeDaemonClient(hostId));
    const ws = yield* FakeWebSocket.next(opened);
    yield* ws.reply(0, HELLO);
    return { ws, daemon: yield* Fiber.join(client) };
  });
