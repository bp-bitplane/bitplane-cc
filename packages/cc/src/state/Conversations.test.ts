// @vitest-environment node
import { Effect, Exit, PubSub, Scope, Stream, SubscriptionRef } from "effect";
import { AdjutantError } from "../clients/adjutant";
import { type ConversationsClient, makeConversations } from "./Conversations";

const said = (id: string) => ({
  at: 1,
  from: "client" as const,
  m: { type: "message", id, text: id },
});
const live = (text: string) => ({
  at: 1,
  from: "agent" as const,
  m: { type: "stream_event", event: { delta: { text } } },
});
const record = (attachment: number, n: number, r: unknown = said(`m${n}`)) => ({
  method: "adjutant.record" as const,
  params: { attachment, n, record: r },
});
const piece = (attachment: number, text: string) => ({
  method: "adjutant.live" as const,
  params: { attachment, record: live(text) },
});

/** A daemon the test plays: what was asked of it, and a way to send events. */
const daemon = (attach: { attachment: number; last: number } | AdjutantError) =>
  Effect.gen(function* () {
    const records = yield* PubSub.unbounded<unknown>();
    const events = yield* PubSub.unbounded<unknown>();
    const attached: unknown[] = [];
    const acked: unknown[] = [];
    const stream = (hub: PubSub.PubSub<unknown>) =>
      Effect.map(PubSub.subscribe(hub), (sub) => Stream.fromSubscription(sub));
    const client = {
      adjutant: {
        records: stream(records),
        events: stream(events),
        attach: (params: unknown) =>
          Effect.suspend(() => {
            attached.push(params);
            return attach instanceof AdjutantError ? Effect.fail(attach) : Effect.succeed(attach);
          }),
        ack: (params: unknown) => Effect.sync(() => void acked.push(params)),
      },
    } as unknown as ConversationsClient;
    return {
      client,
      attached,
      acked,
      send: (...all: unknown[]) => Effect.andThen(PubSub.publishAll(records, all), settle),
      tell: (event: unknown) => Effect.andThen(PubSub.publish(events, event), settle),
    };
  });

const settle = Effect.sleep("5 millis");

const test = <A>(effect: Effect.Effect<A, unknown, Scope.Scope>) =>
  Effect.runPromise(effect.pipe(Effect.scoped, Effect.timeout("2 seconds")));

const prompts = (loaded: { conversation: { turns: readonly { prompt?: string }[] } } | undefined) =>
  loaded?.conversation.turns.map((turn) => turn.prompt);

it("shows a conversation once all its stored records are there, and acknowledges each", () =>
  test(
    Effect.gen(function* () {
      const conversations = yield* makeConversations;
      const d = yield* daemon({ attachment: 7, last: 3 });
      yield* conversations.connect(d.client);
      yield* conversations.show("s1", "claude");
      yield* settle;
      expect(d.attached).toEqual([{ session: "s1", after: 0 }]);

      yield* d.send(record(7, 1), record(7, 2));
      const loading = (yield* SubscriptionRef.get(conversations.ref)).get("s1");
      expect(loading).toMatchObject({ current: false });
      expect(prompts(loading)).toEqual([]);

      yield* d.send(record(7, 3));
      const loaded = (yield* SubscriptionRef.get(conversations.ref)).get("s1");
      expect(loaded).toMatchObject({ current: true });
      expect(prompts(loaded)).toEqual(["m1", "m2", "m3"]);
      expect(d.acked).toEqual([1, 2, 3].map((n) => ({ attachment: 7, n })));
    }),
  ));

it("goes on after the last record on the next connection, without the half-written text", () =>
  test(
    Effect.gen(function* () {
      const conversations = yield* makeConversations;
      const first = yield* daemon({ attachment: 7, last: 1 });
      const scope = yield* Scope.make();
      yield* conversations.connect(first.client).pipe(Scope.provide(scope));
      yield* conversations.show("s1", "claude");
      yield* first.send(record(7, 1), piece(7, "Hel"));
      const before = (yield* SubscriptionRef.get(conversations.ref)).get("s1");
      expect(before?.conversation.turns[0]?.live?.text).toBe("Hel");

      yield* Scope.close(scope, Exit.void);
      const away = (yield* SubscriptionRef.get(conversations.ref)).get("s1");
      expect(away).toMatchObject({ current: false, connection: 1 });
      expect(away?.conversation.turns[0]?.live).toBeUndefined();

      const second = yield* daemon({ attachment: 1, last: 2 });
      yield* conversations.connect(second.client);
      yield* settle;
      expect(second.attached).toEqual([{ session: "s1", after: 1 }]);
      yield* second.send(record(1, 2));
      const after = (yield* SubscriptionRef.get(conversations.ref)).get("s1");
      expect(after).toMatchObject({ current: true, connection: 2 });
      expect(prompts(after)).toEqual(["m1", "m2"]);
    }),
  ));

it("acknowledges the last record again during a long text, so that it keeps coming", () =>
  test(
    Effect.gen(function* () {
      const conversations = yield* makeConversations;
      const d = yield* daemon({ attachment: 7, last: 1 });
      yield* conversations.connect(d.client);
      yield* conversations.show("s1", "claude");
      yield* d.send(record(7, 1), ...Array.from({ length: 400 }, () => piece(7, "x")));
      expect(d.acked).toEqual([1, 1, 1].map((n) => ({ attachment: 7, n })));
    }),
  ));

it("forgets a conversation that was closed, here or while cc was away", () =>
  test(
    Effect.gen(function* () {
      const conversations = yield* makeConversations;
      const d = yield* daemon({ attachment: 7, last: 0 });
      const scope = yield* Scope.make();
      yield* conversations.connect(d.client).pipe(Scope.provide(scope));
      yield* conversations.show("s1", "claude");
      yield* conversations.show("s2", "claude");
      yield* settle;
      yield* d.tell({ method: "adjutant.removed", params: { session: "s1" } });
      expect([...(yield* SubscriptionRef.get(conversations.ref)).keys()]).toEqual(["s2"]);

      yield* Scope.close(scope, Exit.void);
      const gone = new AdjutantError({ code: "UNKNOWN_SESSION", message: "gone" });
      yield* conversations.connect((yield* daemon(gone)).client);
      yield* settle;
      expect((yield* SubscriptionRef.get(conversations.ref)).size).toBe(0);
    }),
  ));
