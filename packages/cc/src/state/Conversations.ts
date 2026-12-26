import { Effect, Scope, Stream, SubscriptionRef } from "effect";
import { type Conversation, dropLive, EMPTY_CONVERSATION } from "../adjutant/conversation";
import type { AdjutantRecord } from "../adjutant/record";
import { reducerOf } from "../adjutant/reducers";
import { type AdjutantOptions, toRecord } from "../clients/adjutant";
import type { DaemonClient } from "../clients/DaemonClient";

/** An Adjutant session's conversation, as far as this client has it. */
export interface LoadedConversation {
  readonly conversation: Conversation;
  /** It is up to date: the stored records have arrived, and new ones follow. */
  readonly current: boolean;
  /** Counts the connections to the host. */
  readonly connection: number;
  /** Undefined until the agent reports them. */
  readonly options?: AdjutantOptions;
}

export type ConversationsClient = {
  readonly adjutant: Pick<DaemonClient["adjutant"], "attach" | "ack" | "records" | "events">;
};

export type Conversations = Effect.Success<typeof makeConversations>;

/**
 * The conversations of one host whose tabs were shown, kept across connections: each connection
 * attaches after the last record that arrived.
 */
export const makeConversations = Effect.gen(function* () {
  const ref = yield* SubscriptionRef.make<ReadonlyMap<string, LoadedConversation>>(new Map());
  const entries = new Map<string, Entry>();
  let conn: Connection | undefined;
  let connection = 0;

  const publish = (session: string, entry: Entry) =>
    SubscriptionRef.update(ref, (all) => {
      const { conversation, options } = entry;
      const current = entry.last !== undefined && entry.n >= entry.last;
      return new Map(all).set(session, {
        conversation,
        current,
        connection,
        ...(options && { options }),
      });
    });

  const forget = (session: string) =>
    Effect.suspend(() => {
      if (!entries.delete(session)) return Effect.void;
      return SubscriptionRef.update(ref, (all) => {
        const next = new Map(all);
        next.delete(session);
        return next;
      });
    });

  const attach = (c: Connection, session: string, entry: Entry) => {
    c.opening++;
    return c.client.adjutant.attach({ session, after: entry.n }).pipe(
      Effect.flatMap(({ attachment, last }) =>
        Effect.gen(function* () {
          if (conn !== c) return;
          c.byAttachment.set(attachment, session);
          entry.last = last;
          yield* publish(session, entry);
          // What came before this reply was seen.
          const early = c.early.get(attachment) ?? [];
          c.early.delete(attachment);
          for (const event of early) yield* apply(c, event);
        }),
      ),
      // Closed while cc was away.
      Effect.catchTag("AdjutantError", ({ code }) =>
        code === "UNKNOWN_SESSION" ? forget(session) : Effect.void,
      ),
      Effect.catch((error) => Effect.logWarning(`Attaching ${session} failed`, error)),
      Effect.ensuring(
        Effect.sync(() => {
          if (--c.opening === 0) c.early.clear();
        }),
      ),
      Effect.forkIn(c.scope),
      Effect.asVoid,
    );
  };

  const apply = (c: Connection, event: AttachmentEvent): Effect.Effect<void> => {
    const { attachment } = event.params;
    const session = c.byAttachment.get(attachment);
    const entry = session === undefined ? undefined : entries.get(session);
    if (session === undefined || !entry) {
      if (c.opening > 0) c.early.set(attachment, [...(c.early.get(attachment) ?? []), event]);
      return Effect.void;
    }
    switch (event.method) {
      case "adjutant.options": {
        const { attachment: _, ...options } = event.params;
        entry.options = options;
        return publish(session, entry);
      }
      case "adjutant.live":
        entry.conversation = entry.reduce(entry.conversation, toRecord(event.params.record));
        // The daemon stops the live text of one long message until it hears from the client.
        return Effect.andThen(
          publish(session, entry),
          ++entry.live % LIVE_PER_ACK === 0
            ? quiet(c.client.adjutant.ack({ attachment, n: entry.n }))
            : Effect.void,
        );
      case "adjutant.record": {
        const { n, record } = event.params;
        if (n > entry.n) {
          entry.n = n;
          entry.conversation = entry.reduce(entry.conversation, toRecord(record));
        }
        const ack = quiet(c.client.adjutant.ack({ attachment, n }));
        // A long conversation is drawn once, not again for each of its records.
        const loading = entry.last === undefined || entry.n < entry.last;
        return loading ? ack : Effect.andThen(publish(session, entry), ack);
      }
    }
  };

  return {
    ref,
    // Follows the conversations on `client` until the scope closes, which is the connection ending.
    connect: (client: ConversationsClient) =>
      Effect.gen(function* () {
        const records = yield* client.adjutant.records;
        const sessions = yield* client.adjutant.events;
        const scope = yield* Scope.Scope;
        const c: Connection = {
          client,
          scope,
          byAttachment: new Map(),
          early: new Map(),
          opening: 0,
        };
        conn = c;
        connection++;
        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            if (conn === c) conn = undefined;
            for (const [session, entry] of entries) {
              entry.last = undefined;
              // The live text goes on only in part, and comes again in a record.
              entry.conversation = dropLive(entry.conversation);
              yield* publish(session, entry);
            }
          }),
        );
        yield* Effect.forkScoped(Stream.runForEach(records, (event) => apply(c, event)));
        yield* Effect.forkScoped(
          Stream.runForEach(sessions, (event) =>
            event.method === "adjutant.removed" ? forget(event.params.session) : Effect.void,
          ),
        );
        for (const [session, entry] of entries) yield* attach(c, session, entry);
      }),

    // Loads the conversation and follows it until its session closes.
    show: (session: string, kind: string) =>
      Effect.suspend(() => {
        const reduce = reducerOf(kind);
        if (!reduce || entries.has(session)) return Effect.void;
        const entry: Entry = { reduce, conversation: EMPTY_CONVERSATION, n: 0, live: 0 };
        entries.set(session, entry);
        return conn ? attach(conn, session, entry) : Effect.void;
      }),
  };
});

/** Live text comes in small pieces: this many are far below the daemon's window of 1 MB. */
const LIVE_PER_ACK = 200;

interface Entry {
  readonly reduce: (c: Conversation, record: AdjutantRecord) => Conversation;
  conversation: Conversation;
  /** The last record that arrived. */
  n: number;
  /** The newest record when it was attached; undefined while it isn't. */
  last?: number | undefined;
  /** Pieces of live text so far. */
  live: number;
  options?: AdjutantOptions;
}

type AttachmentEvent = Stream.Success<Effect.Success<ConversationsClient["adjutant"]["records"]>>;

interface Connection {
  client: ConversationsClient;
  scope: Scope.Scope;
  byAttachment: Map<number, string>;
  /** Events of attachments whose reply hasn't been read yet, kept while any is opening. */
  early: Map<number, AttachmentEvent[]>;
  opening: number;
}

const quiet = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.ignore(effect.pipe(Effect.tapError((error) => Effect.logDebug(error))));
