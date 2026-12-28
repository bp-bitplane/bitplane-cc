// @vitest-environment node
import net from "node:net";
import { Effect, Layer, type Scope, Stream, SubscriptionRef } from "effect";
import { Socket } from "effect/socket";
import { GatewayEndpoint } from "../GatewayEndpoint";
import { DefaultGatewayState, GatewayState } from "../state/GatewayState";
import { makeDaemonClient } from "./DaemonClient";
import { makeRpcClient, RpcError } from "./RpcClient";

// Runs against the Docker gateway of `pnpm web:gateway`; skipped when it isn't up.
const GATEWAY = { host: "127.0.0.1", port: 7422 };
const gatewayUp = await reachable(GATEWAY.port);

const hello = {
  protocolVersion: 1,
  minProtocolVersion: 1,
  client: { name: "bitplane-cc-test", version: "0.0.0" },
};

describe.skipIf(!gatewayUp)("against the gateway", () => {
  it("says hello", async () => {
    const result = await run(
      `ws://${GATEWAY.host}:${GATEWAY.port}`,
      Effect.gen(function* () {
        const client = yield* makeRpcClient("/ws");
        return yield* client.call("gateway.hello", hello);
      }),
    );

    expect(result).toMatchObject({ protocolVersion: 1, gateway: { name: "bpg-server" } });
  });

  it("fails an unknown method with the gateway's error", async () => {
    const error = await run(
      `ws://${GATEWAY.host}:${GATEWAY.port}`,
      Effect.gen(function* () {
        const client = yield* makeRpcClient("/ws");
        yield* client.call("gateway.hello", hello);
        return yield* Effect.flip(client.call("no.such.method", {}));
      }),
    );

    expect(error).toBeInstanceOf(RpcError);
    expect(error).toMatchObject({ code: -32601 });
  });

  it("says hello to the local host's daemon and lists its sessions", async () => {
    const { hello, sessions } = await run(
      `ws://${GATEWAY.host}:${GATEWAY.port}`,
      Effect.gen(function* () {
        const daemon = yield* makeDaemonClient("local");
        return { hello: daemon.hello, sessions: yield* daemon.session.list };
      }),
      "15 seconds",
    );

    expect(hello).toMatchObject({ protocolVersion: 1, daemon: { name: "bitplane-sessiond" } });
    expect(sessions).toMatchObject({ sessions: expect.any(Array) });
  }, 20_000);

  it("loads the hosts into the state", async () => {
    const state = await run(
      `ws://${GATEWAY.host}:${GATEWAY.port}`,
      Effect.gen(function* () {
        const { ref } = yield* GatewayState;
        return yield* SubscriptionRef.changes(ref).pipe(
          Stream.filter((data) => data.hosts !== undefined),
          Stream.runHead,
        );
      }).pipe(Effect.provide(DefaultGatewayState)),
    );

    expect(state).toMatchObject({ _tag: "Some", value: { hosts: expect.any(Array) } });
  });

  it("reconnects and reloads the hosts after the connection drops", async () => {
    const proxy = await dropProxy(GATEWAY);
    const loads = await run(
      `ws://127.0.0.1:${proxy.port}`,
      Effect.gen(function* () {
        const { ref } = yield* GatewayState;
        let count = 0;
        return yield* SubscriptionRef.changes(ref).pipe(
          Stream.filter((data) => data.hosts !== undefined && data.error === undefined),
          Stream.tap(() =>
            Effect.sync(() => {
              count += 1;
              if (count === 1) proxy.dropAll();
            }),
          ),
          Stream.take(2),
          Stream.runCount,
        );
      }).pipe(Effect.provide(DefaultGatewayState)),
      "8 seconds",
    ).finally(proxy.close);

    expect(loads).toBe(2);
    expect(proxy.connections()).toBe(2);
  }, 15_000);
});

function run<A, E>(
  gatewayUrl: string,
  effect: Effect.Effect<A, E, GatewayEndpoint | Socket.WebSocketConstructor | Scope.Scope>,
  timeout: `${number} seconds` = "5 seconds",
): Promise<A> {
  return Effect.runPromise(
    effect.pipe(
      Effect.scoped,
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(GatewayEndpoint, { url: gatewayUrl, ready: Effect.void }),
          Socket.layerWebSocketConstructorGlobal,
        ),
      ),
      Effect.timeout(timeout),
    ),
  );
}

function reachable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(500);
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.once("timeout", () => done(false));
  });
}

/** A TCP proxy to the gateway that can cut every connection through it. */
async function dropProxy(target: { host: string; port: number }) {
  const open = new Set<net.Socket>();
  let opened = 0;
  const server = net.createServer((client) => {
    opened += 1;
    const upstream = net.connect(target.port, target.host);
    client.pipe(upstream);
    upstream.pipe(client);
    for (const socket of [client, upstream]) {
      open.add(socket);
      const drop = () => {
        client.destroy();
        upstream.destroy();
        open.delete(socket);
      };
      socket.on("error", drop);
      socket.on("close", drop);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as net.AddressInfo;
  return {
    port,
    connections: () => opened,
    dropAll: () => {
      for (const socket of open) socket.destroy();
    },
    close: () => {
      server.close();
    },
  };
}
