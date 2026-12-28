import type { GatewayHelloResult } from "@bitplane/protocol/schema";
import { Effect, Exit, Layer, Option, type Scope } from "effect";
import { Socket } from "effect/socket";
import { GatewayEndpoint } from "../backend/GatewayEndpoint";

/** An open WebSocket that records what is sent and lets a test play the server. */
export class FakeWebSocket extends EventTarget {
  static readonly CLOSED = 3;
  // Every socket opened so far, the latest last.
  static readonly opened: FakeWebSocket[] = [];
  readyState = 1;
  readonly sent: string[] = [];
  // Binary messages, apart from the text ones in `sent`.
  readonly sentBinary: Uint8Array[] = [];

  constructor(readonly url: string) {
    super();
    FakeWebSocket.opened.push(this);
  }

  send(data: string | Uint8Array) {
    if (typeof data === "string") this.sent.push(data);
    else this.sentBinary.push(data);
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

  static get last(): FakeWebSocket | undefined {
    return FakeWebSocket.opened.at(-1);
  }

  /** Waits until a socket is open beyond the first `count`, and returns it. */
  static next(count: number): Effect.Effect<FakeWebSocket> {
    return Effect.gen(function* () {
      while (FakeWebSocket.opened.length <= count) yield* Effect.yieldNow;
      return FakeWebSocket.opened[count] as FakeWebSocket;
    });
  }

  /** Answers the `index`th request with `result`, and returns the request. */
  reply(index: number, result: unknown) {
    return Effect.tap(this.request(index), (request) =>
      Effect.sync(() => this.receive({ jsonrpc: "2.0", id: request.id, result })),
    );
  }

  /** Answers the `index`th request with a JSON-RPC error, and returns the request. */
  replyError(index: number, error: { code: number; message: string; data?: unknown }) {
    return Effect.tap(this.request(index), (request) =>
      Effect.sync(() => this.receive({ jsonrpc: "2.0", id: request.id, error })),
    );
  }

  /** Answers the `nth` request (from 0) of `method` with `result`, and returns the request. */
  replyTo(method: string, result: unknown, nth = 0) {
    return Effect.flatMap(this.indexOf(method, nth), (index) => this.reply(index, result));
  }

  /** Answers the `nth` request (from 0) of `method` with a JSON-RPC error, and returns it. */
  errorTo(method: string, error: { code: number; message: string; data?: unknown }, nth = 0) {
    return Effect.flatMap(this.indexOf(method, nth), (index) => this.replyError(index, error));
  }

  /** Waits until the `nth` request (from 0) of `method` was sent, and returns its index. */
  indexOf(method: string, nth = 0): Effect.Effect<number> {
    const request = (index: number) => this.request(index);
    return Effect.gen(function* () {
      for (let index = 0, seen = 0; ; index++) {
        if ((yield* request(index)).method === method && seen++ === nth) return index;
      }
    });
  }

  /** Waits until the `index`th request (from 0) was sent, and returns it parsed. */
  request(index: number): Effect.Effect<{ id: number; method: string; params?: unknown }> {
    const sent = this.sent;
    return Effect.gen(function* () {
      while (sent.length <= index) yield* Effect.yieldNow;
      return JSON.parse(sent[index] ?? "");
    });
  }
}

/** A `gateway.hello` reply. */
export const GATEWAY_HELLO: GatewayHelloResult = {
  protocolVersion: 1,
  daemonVersion: "0.1.0",
  gateway: { name: "bpg-server", version: "0.1.0", instance: "i-1", mode: "explicit" },
};

export const fakeSocket = Layer.mergeAll(
  Layer.succeed(GatewayEndpoint, { url: "ws://gateway.test", ready: Effect.void }),
  Layer.succeed(
    Socket.WebSocketConstructor,
    (url) => new FakeWebSocket(url) as unknown as Socket.WebSocketLike,
  ),
);

export function run<A, E>(
  effect: Effect.Effect<A, E, Scope.Scope | GatewayEndpoint | Socket.WebSocketConstructor>,
): Promise<A> {
  return Effect.runPromise(
    effect.pipe(Effect.scoped, Effect.provide(fakeSocket), Effect.timeout("2 seconds")),
  );
}

export function failureOf<A, E>(exit: Exit.Exit<A, E>): E | undefined {
  return Option.getOrUndefined(Exit.findErrorOption(exit));
}
