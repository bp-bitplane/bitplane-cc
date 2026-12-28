// @vitest-environment node
import { Duration, Effect, Fiber, Layer, Stream, SubscriptionRef } from "effect";
import { TestClock } from "effect/testing";
import { FakeWebSocket, GATEWAY_HELLO, run } from "../../test/fakeWebSocket";
import { GatewayEndpoint } from "../GatewayEndpoint";
import { DefaultGatewayState, GatewayNotConnected, GatewayState } from "./GatewayState";

const host = (id: string) => ({ id, run: "user", transport: "system", status: { state: "ready" } });

it("loads the hosts, follows their changes, and reloads them after reconnecting", async () => {
  const sockets = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const { ref } = yield* GatewayState;
      const hostIds = (want: string) =>
        SubscriptionRef.changes(ref).pipe(
          Stream.map((data) => data.hosts?.map((h) => h.id).join(",")),
          Stream.filter((ids) => ids === want),
          Stream.runHead,
        );

      const first = yield* FakeWebSocket.next(opened);
      yield* first.reply(0, GATEWAY_HELLO);
      yield* first.reply(1, { hosts: [host("a")] });
      yield* hostIds("a");

      first.receive({
        jsonrpc: "2.0",
        method: "gateway.hosts.changed",
        params: { hosts: [host("a"), host("b")] },
      });
      yield* hostIds("a,b");

      first.drop();
      const second = yield* reconnectWithin(1);
      yield* second.reply(0, GATEWAY_HELLO);
      yield* second.reply(1, { hosts: [host("c")] });
      yield* hostIds("c");

      return FakeWebSocket.opened.length - opened;
    }).pipe(withGatewayState),
  );

  expect(sockets).toBe(2);
});

it("retries a failing gateway after 1 s, then 2 s, doubling up to 30 s", async () => {
  await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      yield* GatewayState;
      let ws = yield* FakeWebSocket.next(opened);
      for (const seconds of [1, 2, 4, 8, 16, 30, 30]) {
        yield* ws.replyError(0, { code: -32000, message: "not now" });
        ws = yield* reconnectWithin(seconds);
      }
    }).pipe(withGatewayState),
  );
});

it("starts again from 1 s once the hosts load", async () => {
  await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      yield* GatewayState;
      let ws = yield* FakeWebSocket.next(opened);
      for (const seconds of [1, 2]) {
        yield* ws.replyError(0, { code: -32000, message: "not now" });
        ws = yield* reconnectWithin(seconds);
      }
      yield* ws.reply(0, GATEWAY_HELLO);
      yield* ws.reply(1, { hosts: [] });
      yield* settle;
      ws.drop();
      yield* reconnectWithin(1);
    }).pipe(withGatewayState),
  );
});

it("reconnects at once on retryNow, and starts the backoff again from 1 s", async () => {
  await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const state = yield* GatewayState;
      let ws = yield* FakeWebSocket.next(opened);
      for (const seconds of [1, 2]) {
        yield* ws.replyError(0, { code: -32000, message: "not now" });
        ws = yield* reconnectWithin(seconds);
      }
      yield* ws.replyError(0, { code: -32000, message: "not now" });
      yield* settle;
      const count = FakeWebSocket.opened.length;
      yield* state.retryNow;
      yield* settle;
      expect(FakeWebSocket.opened.length).toBe(count + 1);
      ws = yield* FakeWebSocket.next(count);
      yield* ws.replyError(0, { code: -32000, message: "not now" });
      yield* reconnectWithin(1);
    }).pipe(withGatewayState),
  );
});

it("keeps why the gateway connection failed until the hosts load", async () => {
  const errors = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const { ref } = yield* GatewayState;
      const first = yield* FakeWebSocket.next(opened);
      yield* first.replyError(0, { code: -32000, message: "not now" });
      const second = yield* reconnectWithin(1);
      const failed = (yield* SubscriptionRef.get(ref)).error;
      yield* second.reply(0, GATEWAY_HELLO);
      yield* second.reply(1, { hosts: [host("a")] });
      yield* settle;
      const loaded = (yield* SubscriptionRef.get(ref)).error;
      second.drop();
      yield* settle;
      return [failed, loaded, (yield* SubscriptionRef.get(ref)).error];
    }).pipe(withGatewayState),
  );

  expect(errors).toEqual([expect.stringContaining("not now"), undefined, "the connection closed"]);
});

it("gives up on a gateway that never gets ready, says so, and asks again", async () => {
  let asked = 0;
  await run(
    Effect.gen(function* () {
      const { ref } = yield* GatewayState;
      yield* settle;
      const opened = FakeWebSocket.opened.length;

      yield* TestClock.adjust("30 seconds");
      yield* settle;
      expect((yield* SubscriptionRef.get(ref)).error).toBe(
        "the gateway wasn't ready after 30 seconds",
      );

      yield* TestClock.adjust("1 second");
      yield* FakeWebSocket.next(opened);
      expect(asked).toBe(2);
    }).pipe(
      withGatewayState,
      Effect.provideService(GatewayEndpoint, {
        url: "ws://gateway.test",
        ready: Effect.suspend(() => (asked++ === 0 ? Effect.never : Effect.void)),
      }),
    ),
  );
});

it("keeps the gateway's last hello reply", async () => {
  const hellos = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const { ref } = yield* GatewayState;
      const before = (yield* SubscriptionRef.get(ref)).hello;
      const ws = yield* FakeWebSocket.next(opened);
      yield* ws.reply(0, GATEWAY_HELLO);
      yield* ws.reply(1, { hosts: [] });
      yield* settle;
      const connected = (yield* SubscriptionRef.get(ref)).hello;
      ws.drop();
      yield* settle;
      return [before, connected, (yield* SubscriptionRef.get(ref)).hello];
    }).pipe(withGatewayState),
  );

  expect(hellos).toEqual([undefined, GATEWAY_HELLO, GATEWAY_HELLO]);
});

it("restarts a host on the connected gateway", async () => {
  const { request, before } = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const state = yield* GatewayState;
      const before = yield* Effect.flip(state.restartHost("a"));
      const ws = yield* FakeWebSocket.next(opened);
      yield* ws.reply(0, GATEWAY_HELLO);
      yield* ws.reply(1, { hosts: [host("a")] });
      yield* settle;

      const restart = yield* Effect.forkChild(state.restartHost("a"));
      const request = yield* ws.reply(2, {});
      yield* Fiber.join(restart);
      return { request, before };
    }).pipe(withGatewayState),
  );

  expect(before).toBeInstanceOf(GatewayNotConnected);
  expect(request).toMatchObject({ method: "gateway.hosts.restart", params: { id: "a" } });
});

it("keeps whether the gateway's saved config waits for a restart, undefined when it can't save", async () => {
  const pending = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const { ref } = yield* GatewayState;
      const ws = yield* FakeWebSocket.next(opened);
      yield* ws.reply(0, GATEWAY_HELLO);
      yield* ws.reply(1, { hosts: [host("a")] });
      yield* settle;
      const old = (yield* SubscriptionRef.get(ref)).pendingRestart;
      ws.receive({
        jsonrpc: "2.0",
        method: "gateway.hosts.changed",
        params: { hosts: [host("a")], pendingRestart: true },
      });
      yield* settle;
      return [old, (yield* SubscriptionRef.get(ref)).pendingRestart];
    }).pipe(withGatewayState),
  );

  expect(pending).toEqual([undefined, true]);
});

it("saves a host's icon on the connected gateway", async () => {
  const request = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const state = yield* GatewayState;
      const ws = yield* FakeWebSocket.next(opened);
      yield* ws.reply(0, GATEWAY_HELLO);
      yield* ws.reply(1, { hosts: [host("a")], pendingRestart: false });
      yield* settle;

      const save = yield* Effect.forkChild(state.setIcon("a", null));
      const request = yield* ws.reply(2, {});
      yield* Fiber.join(save);
      return request;
    }).pipe(withGatewayState),
  );

  expect(request).toMatchObject({
    method: "gateway.hosts.setIcon",
    params: { id: "a", icon: null },
  });
});

// The state on a test clock, which the test can also move.
const withGatewayState = Effect.provide(
  DefaultGatewayState.pipe(Layer.provideMerge(TestClock.layer())),
);

// Lets every fiber run until it waits on the clock or a socket.
const settle = Effect.repeat(Effect.yieldNow, { times: 50 });

// Expects no new socket before 80% of `seconds` has passed, and one by `seconds`.
function reconnectWithin(seconds: number) {
  return Effect.gen(function* () {
    const count = FakeWebSocket.opened.length;
    yield* settle;
    yield* TestClock.adjust(Duration.millis(seconds * 800 - 1));
    yield* settle;
    expect(FakeWebSocket.opened.length).toBe(count);
    yield* TestClock.adjust(Duration.millis(seconds * 200 + 1));
    return yield* FakeWebSocket.next(count);
  });
}
