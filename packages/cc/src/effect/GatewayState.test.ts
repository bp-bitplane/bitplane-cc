// @vitest-environment node
import { Effect, Stream, SubscriptionRef } from "effect";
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
      const second = yield* FakeWebSocket.next(opened + 1);
      yield* second.reply(0, GATEWAY_HELLO);
      yield* second.reply(1, { hosts: [host("c")] });
      yield* hostIds("c");

      return FakeWebSocket.opened.length - opened;
    }).pipe(Effect.provide(DefaultGatewayState)),
  );

  expect(sockets).toBe(2);
});
