// @vitest-environment node
import { Duration, Effect, Layer, Stream, SubscriptionRef } from "effect";
import { TestClock } from "effect/testing";
import { FakeWebSocket, GATEWAY_HELLO, run } from "../test/fakeWebSocket";
import { DefaultGatewayState, GatewayState } from "./GatewayState";

const host = (id: string) => ({ id, run: "user", transport: "system", status: { state: "ready" } });

it("loads the hosts, follows their changes, and reloads them after reconnecting", async () => {
  const sockets = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const { ref } = yield* GatewayState;
      const hostIds = (want: string) =>
        SubscriptionRef.changes(ref).pipe(
          Stream.map((data) => data?.hosts.map((h) => h.id).join(",")),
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
