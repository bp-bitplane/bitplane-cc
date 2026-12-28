// @vitest-environment node
import { Context, Effect, Layer, SubscriptionRef } from "effect";
import { FakeWebSocket, GATEWAY_HELLO } from "../test/fakeWebSocket";
import {
  CcSettingsFile,
  CcSettingsState,
  GatewayEndpoint,
  GatewayState,
  GatewayUnavailable,
  startBackend,
} from ".";
import { jsonSettingsFile } from "./state/jsonSettingsFile";

beforeEach(() => {
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("runs without a UI: reads cc's settings, then connects to the gateway", async () => {
  const sockets = FakeWebSocket.opened.length;
  const backend = await startBackend(platform(Effect.void));

  const settings = Context.get(backend.services, CcSettingsState).ref;
  expect(Effect.runSync(SubscriptionRef.get(settings)).accent).toBe("#7c8cff");

  const socket = await Effect.runPromise(FakeWebSocket.next(sockets));
  expect(socket.url).toBe("ws://gateway.test/ws");
  await Effect.runPromise(socket.replyTo("gateway.hello", GATEWAY_HELLO));
  await Effect.runPromise(socket.replyTo("gateway.hosts.watch", { hosts: [] }));
  await vi.waitFor(() => expect(gateway(backend)).toMatchObject({ hosts: [], error: undefined }));

  await backend.stop();
  expect(socket.readyState).toBe(FakeWebSocket.CLOSED);
});

it("asks for the gateway before every connection, and says why there is none", async () => {
  const sockets = FakeWebSocket.opened.length;
  let asked = 0;
  const ready = Effect.suspend(() =>
    asked++ === 0 ? new GatewayUnavailable({ message: "bpg-server exited" }) : Effect.void,
  );
  const backend = await startBackend(platform(ready));
  await vi.waitFor(() => expect(gateway(backend).error).toBe("bpg-server exited"));
  expect(FakeWebSocket.opened).toHaveLength(sockets);

  Effect.runSync(Context.get(backend.services, GatewayState).retryNow);
  const first = await Effect.runPromise(FakeWebSocket.next(sockets));
  first.drop();
  await vi.waitFor(() => expect(gateway(backend).error).toBe("the connection closed"));
  Effect.runSync(Context.get(backend.services, GatewayState).retryNow);
  await Effect.runPromise(FakeWebSocket.next(sockets + 1));

  expect(asked).toBe(3);
  await backend.stop();
});

const gateway = (backend: Awaited<ReturnType<typeof startBackend>>) =>
  Effect.runSync(SubscriptionRef.get(Context.get(backend.services, GatewayState).ref));

const platform = (ready: GatewayEndpoint["Service"]["ready"]) =>
  Layer.merge(
    Layer.succeed(GatewayEndpoint, { url: "http://gateway.test", ready }),
    Layer.succeed(
      CcSettingsFile,
      jsonSettingsFile({
        path: "/memory",
        read: Effect.succeed('{"accent": "#7c8cff"}'),
        write: () => Effect.void,
      }),
    ),
  );
