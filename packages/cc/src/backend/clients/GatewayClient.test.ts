// @vitest-environment node
import { Effect, Fiber, Stream } from "effect";
import { FakeWebSocket, failureOf, GATEWAY_HELLO, run } from "../../test/fakeWebSocket";
import { makeGatewayClient } from "./GatewayClient";
import { BadReply } from "./rpcMethods";

const BOX = { id: "box", run: "user", transport: "system", status: { state: "ready" } };

it("says hello with the protocol's versions and keeps the reply", async () => {
  const { request, gateway } = await run(
    Effect.gen(function* () {
      const { ws, gateway } = yield* connect;
      return { request: yield* ws.request(0), gateway };
    }),
  );

  expect(request).toMatchObject({
    method: "gateway.hello",
    params: { protocolVersion: 1, minProtocolVersion: 1, client: { name: "bitplane-cc" } },
  });
  expect(gateway.hello).toEqual(GATEWAY_HELLO);
});

it("fails to connect when the hello reply doesn't decode", async () => {
  const exit = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const client = yield* Effect.forkChild(makeGatewayClient);
      const ws = yield* FakeWebSocket.next(opened);
      yield* ws.reply(0, { protocolVersion: "one" });
      return yield* Fiber.await(client);
    }),
  );

  expect(failureOf(exit)).toBeInstanceOf(BadReply);
  expect(failureOf(exit)).toMatchObject({ method: "gateway.hello" });
});

it("decodes the watched hosts", async () => {
  const hosts = await run(
    Effect.gen(function* () {
      const { ws, gateway } = yield* connect;
      const watch = yield* Effect.forkChild(gateway.hosts.watch);
      const request = yield* ws.reply(1, { hosts: [{ ...BOX, transport: "tunnel" }] });
      expect(request.method).toBe("gateway.hosts.watch");
      return yield* Fiber.join(watch);
    }),
  );

  expect(hosts).toEqual({
    hosts: [{ ...BOX, transport: "unknown", icon: null, savedIcon: null }],
    pendingRestart: null,
  });
});

it("fails a call whose reply doesn't decode", async () => {
  const error = await run(
    Effect.gen(function* () {
      const { ws, gateway } = yield* connect;
      const watch = yield* Effect.forkChild(Effect.flip(gateway.hosts.watch));
      yield* ws.reply(1, { hosts: 1 });
      return yield* Fiber.join(watch);
    }),
  );

  expect(error).toBeInstanceOf(BadReply);
  expect(error).toMatchObject({ method: "gateway.hosts.watch" });
});

it("streams host changes, skipping other events and bad ones", async () => {
  const changes = await run(
    Effect.gen(function* () {
      const { ws, gateway } = yield* connect;
      const changes = yield* gateway.hosts.changed;
      ws.receive({ jsonrpc: "2.0", method: "gateway.other", params: { hosts: [] } });
      ws.receive({ jsonrpc: "2.0", method: "gateway.hosts.changed", params: { hosts: 1 } });
      ws.receive({ jsonrpc: "2.0", method: "gateway.hosts.changed", params: { hosts: [BOX] } });
      ws.drop();
      return yield* Stream.runCollect(changes);
    }),
  );

  expect(changes).toEqual([
    { hosts: [{ ...BOX, icon: null, savedIcon: null }], pendingRestart: null },
  ]);
});

it("sends a restart and returns nothing", async () => {
  const { request, result } = await run(
    Effect.gen(function* () {
      const { ws, gateway } = yield* connect;
      const restart = yield* Effect.forkChild(gateway.hosts.restart({ id: "box" }));
      const request = yield* ws.reply(1, {});
      return { request, result: yield* Fiber.join(restart) };
    }),
  );

  expect(request).toMatchObject({ method: "gateway.hosts.restart", params: { id: "box" } });
  expect(result).toBeUndefined();
});

// A client whose hello the fake gateway answered.
const connect = Effect.gen(function* () {
  const opened = FakeWebSocket.opened.length;
  const client = yield* Effect.forkChild(makeGatewayClient);
  const ws = yield* FakeWebSocket.next(opened);
  yield* ws.reply(0, GATEWAY_HELLO);
  return { ws, gateway: yield* Fiber.join(client) };
});
