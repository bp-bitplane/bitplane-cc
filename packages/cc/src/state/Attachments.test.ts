// @vitest-environment node
import type { AttachmentError, AttachmentOpenResult } from "@bitplane/protocol/schema";
import { Deferred, Effect, Exit, PubSub, Scope, Stream } from "effect";
import type { OutputFrame } from "../clients/DaemonClient";
import { UnknownSession } from "../clients/rpcMethods";
import {
  type Attachments,
  type AttachmentsClient,
  makeAttachments,
  type TerminalSink,
} from "./Attachments";

it("draws an attached session's snapshot and output, acking each frame", async () => {
  const { sink, daemon } = await run(
    Effect.gen(function* () {
      const attachments = yield* makeAttachments;
      const daemon = yield* fakeDaemon;
      yield* attachments.connect(daemon.client);
      const sink = fakeSink();
      yield* attach(attachments, "s1", sink, 80, 24);
      yield* daemon.replyOpen(0, 3);
      yield* daemon.frame("snapshot", 3, "$ ");
      yield* daemon.frame("output", 3, "ls");
      yield* until(() => daemon.acks().length === 2);
      return { sink: sink.log, daemon };
    }),
  );

  expect(daemon.opens[0]?.params).toEqual({ session: "s1", cols: 80, rows: 24 });
  expect(sink).toEqual(["reset", "$ ", "ls"]);
  expect(daemon.acks()).toEqual([
    { attachment: 3, bytes: 2 },
    { attachment: 3, bytes: 4 },
  ]);
});

it("draws frames that beat the open reply once it arrives, in order", async () => {
  const sink = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      const sink = fakeSink();
      yield* attach(attachments, "s1", sink, 80, 24);
      yield* daemon.frame("snapshot", 3, "$ ");
      yield* daemon.frame("output", 3, "x");
      yield* daemon.replyOpen(0, 3);
      return sink.log;
    }),
  );

  expect(sink).toEqual(["reset", "$ ", "x"]);
});

it("resets the terminal for a snapshot that arrives mid-stream", async () => {
  const sink = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      const sink = fakeSink();
      yield* attach(attachments, "s1", sink, 80, 24);
      yield* daemon.replyOpen(0, 3);
      yield* daemon.frame("snapshot", 3, "a");
      yield* daemon.frame("output", 3, "b");
      yield* daemon.frame("snapshot", 3, "ab");
      return sink.log;
    }),
  );

  expect(sink).toEqual(["reset", "a", "b", "reset", "ab"]);
});

it("sends input typed while the attachment opens after the reply, as one frame", async () => {
  const input = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      yield* attach(attachments, "s1", fakeSink(), 80, 24);
      yield* attachments.input("s1", bytes("l"));
      yield* attachments.input("s1", bytes("s"));
      const before = daemon.of("input").length;
      yield* daemon.replyOpen(0, 3);
      yield* attachments.input("s1", bytes("\r"));
      return { before, after: daemon.of("input") };
    }),
  );

  expect(input).toEqual({
    before: 0,
    after: [
      { attachment: 3, data: "ls" },
      { attachment: 3, data: "\r" },
    ],
  });
});

it("sends the size the terminal took while it opened, once attached", async () => {
  const { opens, resizes } = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      yield* attach(attachments, "s1", fakeSink(), 80, 24);
      yield* attachments.resize("s1", 100, 30);
      yield* daemon.replyOpen(0, 3);
      yield* attachments.resize("s1", 120, 40);
      return { opens: daemon.opens.map((o) => o.params), resizes: daemon.of("resize") };
    }),
  );

  expect(opens).toEqual([{ session: "s1", cols: 80, rows: 24 }]);
  expect(resizes).toEqual([
    { attachment: 3, cols: 100, rows: 30 },
    { attachment: 3, cols: 120, rows: 40 },
  ]);
});

it("drops input typed while disconnected", async () => {
  const input = await run(
    Effect.gen(function* () {
      const attachments = yield* makeAttachments;
      const daemon = yield* fakeDaemon;
      const first = yield* connection(() => attachments.connect(daemon.client));
      yield* attach(attachments, "s1", fakeSink(), 80, 24);
      yield* daemon.replyOpen(0, 3);
      yield* first.drop;
      yield* attachments.input("s1", bytes("lost"));
      return daemon.of("input");
    }),
  );

  expect(input).toEqual([]);
});

it("reopens every attachment on the next connection and redraws from its snapshot", async () => {
  const { sink, opens, acks } = await run(
    Effect.gen(function* () {
      const attachments = yield* makeAttachments;
      const before = yield* fakeDaemon;
      const first = yield* connection(() => attachments.connect(before.client));
      const sink = fakeSink();
      yield* attach(attachments, "s1", sink, 80, 24);
      yield* attach(attachments, "s2", fakeSink(), 80, 24);
      yield* before.replyOpen(0, 3);
      yield* before.replyOpen(1, 4);
      yield* before.frame("snapshot", 3, "old");
      yield* attachments.resize("s1", 100, 30);
      yield* first.drop;

      const after = yield* fakeDaemon;
      yield* connection(() => attachments.connect(after.client));
      yield* after.replyOpen(0, 1);
      yield* after.replyOpen(1, 2);
      yield* after.frame("snapshot", 1, "new");
      return { sink: sink.log, opens: after.opens.map((o) => o.params), acks: after.acks() };
    }),
  );

  expect(opens).toEqual([
    { session: "s1", cols: 100, rows: 30 },
    { session: "s2", cols: 80, rows: 24 },
  ]);
  expect(sink).toEqual(["reset", "old", "reset", "new"]);
  expect(acks).toEqual([{ attachment: 1, bytes: 3 }]);
});

it("closes the attachment when released, and draws nothing more", async () => {
  const { closes, sink } = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      const sink = fakeSink();
      const release = yield* attachments.attach("s1", sink, 80, 24);
      yield* daemon.replyOpen(0, 3);
      yield* release;
      yield* daemon.frame("output", 3, "late");
      return { closes: daemon.of("close"), sink: sink.log };
    }),
  );

  expect(closes).toEqual([{ attachment: 3 }]);
  expect(sink).toEqual([]);
});

it("closes an attachment whose open reply comes after its release", async () => {
  const { closes, sink } = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      const sink = fakeSink();
      const release = yield* attachments.attach("s1", sink, 80, 24);
      yield* release;
      yield* daemon.frame("snapshot", 3, "$ ");
      yield* daemon.replyOpen(0, 3);
      return { closes: daemon.of("close"), sink: sink.log };
    }),
  );

  expect(closes).toEqual([{ attachment: 3 }]);
  expect(sink).toEqual([]);
});

it("closes the reply of an open that a newer one replaced", async () => {
  const { closes, first, second } = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      const first = fakeSink();
      const second = fakeSink();
      yield* attach(attachments, "s1", first, 80, 24);
      yield* attach(attachments, "s1", second, 80, 24);
      yield* daemon.replyOpen(0, 3);
      yield* daemon.replyOpen(1, 4);
      yield* daemon.frame("snapshot", 3, "old");
      yield* daemon.frame("snapshot", 4, "new");
      return { closes: daemon.of("close"), first: first.log, second: second.log };
    }),
  );

  expect(closes).toEqual([{ attachment: 3 }]);
  expect(first).toEqual([]);
  expect(second).toEqual(["reset", "new"]);
});

it("forgets a removed session without closing its attachment", async () => {
  const { closes, opens } = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      const release = yield* attachments.attach("s1", fakeSink(), 80, 24);
      yield* daemon.replyOpen(0, 3);
      yield* daemon.remove("s1");
      yield* release;
      yield* daemon.error(3, "UNKNOWN_ATTACHMENT");
      return { closes: daemon.of("close"), opens: daemon.opens.length };
    }),
  );

  expect(closes).toEqual([]);
  expect(opens).toBe(1);
});

it("reopens an attachment the daemon no longer knows", async () => {
  const { opens, sink } = await run(
    Effect.gen(function* () {
      const { attachments, daemon } = yield* connected;
      const sink = fakeSink();
      yield* attach(attachments, "s1", sink, 80, 24);
      yield* daemon.replyOpen(0, 3);
      yield* daemon.error(3, "UNKNOWN_ATTACHMENT");
      yield* daemon.replyOpen(1, 5);
      yield* daemon.frame("snapshot", 5, "again");
      return { opens: daemon.opens.length, sink: sink.log };
    }),
  );

  expect(opens).toBe(2);
  expect(sink).toEqual(["reset", "again"]);
});

// Attaches without keeping the release.
const attach = (
  attachments: Attachments,
  session: string,
  sink: TerminalSink,
  cols: number,
  rows: number,
) => Effect.asVoid(attachments.attach(session, sink, cols, rows));

// Attachments served on one connection to a fake daemon.
const connected = Effect.gen(function* () {
  const attachments = yield* makeAttachments;
  const daemon = yield* fakeDaemon;
  yield* attachments.connect(daemon.client);
  return { attachments, daemon };
});

// A daemon's attachment calls, played by the test.
const fakeDaemon = Effect.gen(function* () {
  const frames = yield* PubSub.unbounded<OutputFrame>();
  const errors = yield* PubSub.unbounded<AttachmentError>();
  const removed = yield* PubSub.unbounded<{ session: string }>();
  const opens: Array<{
    params: { session: string; cols: number; rows: number };
    reply: Deferred.Deferred<AttachmentOpenResult, UnknownSession>;
  }> = [];
  const calls: Array<{ method: string; params: unknown }> = [];
  const record = (method: string) => (params: unknown) =>
    Effect.sync(() => {
      calls.push({ method, params });
    });
  const subscribe = <A>(pubsub: PubSub.PubSub<A>) =>
    Effect.map(PubSub.subscribe(pubsub), Stream.fromSubscription);

  const client: AttachmentsClient = {
    attachment: {
      open: (params) =>
        Effect.gen(function* () {
          const reply = yield* Deferred.make<AttachmentOpenResult, UnknownSession>();
          opens.push({ params: params as (typeof opens)[number]["params"], reply });
          return yield* Deferred.await(reply);
        }),
      close: record("close"),
      resize: record("resize"),
      ack: record("ack"),
      input: (attachment, data) => record("input")({ attachment, data: text(data) }),
      frames: subscribe(frames),
      error: subscribe(errors),
    },
    session: { removed: subscribe(removed) },
  };

  return {
    client,
    opens,
    calls,
    of: (method: string) => calls.filter((c) => c.method === method).map((c) => c.params),
    acks: () => calls.filter((c) => c.method === "ack").map((c) => c.params),
    // Answers the `index`th open with attachment `attachment`.
    replyOpen: (index: number, attachment: number) =>
      Effect.gen(function* () {
        yield* until(() => opens.length > index);
        const open = opens[index] as (typeof opens)[number];
        yield* Deferred.succeed(open.reply, {
          attachment,
          session: { id: open.params.session },
        } as unknown as AttachmentOpenResult);
        yield* settle;
      }),
    failOpen: (index: number) =>
      Effect.gen(function* () {
        yield* until(() => opens.length > index);
        const open = opens[index] as (typeof opens)[number];
        yield* Deferred.fail(open.reply, new UnknownSession({ message: "gone", detail: null }));
        yield* settle;
      }),
    frame: (kind: "snapshot" | "output", attachment: number, data: string) =>
      Effect.andThen(
        PubSub.publish(frames, { kind, attachment, offset: 0, data: bytes(data) }),
        settle,
      ),
    error: (attachment: number, code: AttachmentError["code"]) =>
      Effect.andThen(PubSub.publish(errors, { attachment, code, message: code }), settle),
    remove: (session: string) => Effect.andThen(PubSub.publish(removed, { session }), settle),
  };
});

// A terminal that logs what it was told.
const fakeSink = () => {
  const log: string[] = [];
  const sink: TerminalSink & { log: string[] } = {
    log,
    reset: () => log.push("reset"),
    write: (data) => log.push(text(data)),
  };
  return sink;
};

// A connection: a scope whose close is the connection dropping.
const connection = (connect: (scope: Scope.Closeable) => Effect.Effect<void, never, Scope.Scope>) =>
  Effect.gen(function* () {
    const scope = yield* Scope.make();
    yield* connect(scope).pipe(Scope.provide(scope));
    return { drop: Effect.andThen(Scope.close(scope, Exit.void), settle) };
  });

const settle = Effect.gen(function* () {
  for (let i = 0; i < 20; i++) yield* Effect.yieldNow;
});

const until = (condition: () => boolean) =>
  Effect.gen(function* () {
    while (!condition()) yield* Effect.yieldNow;
  });

const bytes = (value: string) => new TextEncoder().encode(value);
const text = (value: Uint8Array) => new TextDecoder().decode(value);

function run<A, E>(effect: Effect.Effect<A, E, Scope.Scope>): Promise<A> {
  return Effect.runPromise(effect.pipe(Effect.scoped, Effect.timeout("2 seconds")));
}
