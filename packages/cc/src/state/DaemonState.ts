import type {
  Agent,
  AgentKindStatus,
  AgentListResult,
  Session,
  SessionOpenParams,
} from "@bitplane/protocol/schema";
import { Effect, Ref, Schema, Stream, SubscriptionRef } from "effect";
import { type DaemonClient, makeDaemonClient } from "../clients/DaemonClient";
import type { Params } from "../clients/rpcMethods";
import { backoffDelay } from "./backoff";

// What a daemon holds, by key; each is undefined until its first list loads.
export type DaemonStateData = { [K in keyof Collections]: Keyed<Collections[K]> | undefined };

export type DaemonState = Effect.Success<ReturnType<typeof makeDaemonState>>;

// The host's daemon isn't connected right now.
export class NotConnected extends Schema.TaggedError<NotConnected>()("NotConnected", {
  hostId: Schema.String,
}) {}

export const makeDaemonState = (hostId: string) =>
  Effect.gen(function* () {
    const ref = yield* SubscriptionRef.make<DaemonStateData>({
      sessions: undefined,
      agents: undefined,
      kinds: undefined,
    });
    // The current connection's client, for calls.
    const client = yield* Ref.make<DaemonClient | undefined>(undefined);

    // Failures and drops since the state last loaded.
    const attempts = yield* Ref.make(0);

    // One pass per connection; its scope closes the connection when the pass ends.
    const pass = Effect.scoped(
      Effect.gen(function* () {
        const daemon = yield* makeDaemonClient(hostId);
        yield* Ref.set(client, daemon);
        yield* Effect.addFinalizer(() => Ref.set(client, undefined));

        // Subscribed before the lists, so no change after their replies is missed.
        const events = Stream.merge(yield* daemon.session.events, yield* daemon.agent.events);

        // What the events said while the lists were in flight, which is newer than the lists.
        let pending: Pending | undefined = {
          sessions: new Map(),
          agents: new Map(),
          kinds: new Map(),
        };
        const change = <K extends keyof Collections>(
          field: K,
          key: string,
          value?: Collections[K],
        ) => {
          (pending?.[field] as Map<string, Collections[K] | undefined> | undefined)?.set(
            key,
            value,
          );
          // Before its first list a collection stays unloaded; the list picks the change up.
          return SubscriptionRef.update(ref, (data) =>
            data[field] === undefined ? data : { ...data, [field]: put(data[field], key, value) },
          );
        };

        const apply = (event: Stream.Success<typeof events>) => {
          switch (event.method) {
            case "session.changed":
              return change("sessions", event.params.session.id, event.params.session);
            case "session.removed":
              return change("sessions", event.params.session);
            case "agent.changed":
              return change("agents", event.params.agent.agentSession, event.params.agent);
            case "agent.removed":
              return change("agents", event.params.agentSession);
            case "agent.kind.changed":
              return change("kinds", event.params.kind, event.params);
          }
        };

        const load = Effect.gen(function* () {
          const [{ sessions }, { agents, kinds }] = yield* Effect.all(
            [daemon.session.list, daemon.agent.list.pipe(Effect.catchTag("RpcError", noAgents))],
            { concurrency: "unbounded" },
          );
          const changed = pending ?? { sessions: new Map(), agents: new Map(), kinds: new Map() };
          pending = undefined;
          yield* SubscriptionRef.set(ref, {
            sessions: merge(sessions, (s) => s.id, changed.sessions),
            agents: merge(agents, (a) => a.agentSession, changed.agents),
            kinds: merge(kinds, (k) => k.kind, changed.kinds),
          });
          yield* Ref.set(attempts, 0);
        });

        // The events end when the connection closes, and with them the pass.
        yield* Effect.all([Stream.runForEach(events, apply), load], {
          concurrency: "unbounded",
          discard: true,
        });
      }),
    );

    yield* Effect.forkScoped(
      Effect.forever(
        Effect.gen(function* () {
          yield* pass.pipe(
            Effect.catch((error) => Effect.logWarning(`Daemon ${hostId} connection failed`, error)),
          );
          const attempt = yield* Ref.getAndUpdate(attempts, (n) => n + 1);
          yield* Effect.sleep(yield* backoffDelay(attempt));
        }),
      ),
    );

    // Opens a session; it reaches `ref` through `session.changed`.
    const openSession = (params: Params<typeof SessionOpenParams>) =>
      Effect.gen(function* () {
        const daemon = yield* Ref.get(client);
        if (daemon === undefined) return yield* new NotConnected({ hostId });
        return (yield* daemon.session.open(params)).session;
      });

    return { ref, openSession };
  });

type Keyed<A> = ReadonlyMap<string, A>;

type Collections = { sessions: Session; agents: Agent; kinds: AgentKindStatus };

// The latest value an event gave each key; undefined once removed.
type Pending = { [K in keyof Collections]: Map<string, Collections[K] | undefined> };

// A daemon without the agent module has no agents to list.
const noAgents = (): Effect.Effect<AgentListResult> => Effect.succeed({ agents: [], kinds: [] });

// `map` with `key` set to `value`, or without `key` when there's no value.
const put = <A>(map: Keyed<A> | undefined, key: string, value: A | undefined): Keyed<A> => {
  const next = new Map(map);
  if (value === undefined) next.delete(key);
  else next.set(key, value);
  return next;
};

// The listed items, with what the events said since applied on top.
const merge = <A>(
  listed: readonly A[],
  keyOf: (item: A) => string,
  changed: ReadonlyMap<string, A | undefined>,
): Keyed<A> => {
  let next: Keyed<A> = new Map(listed.map((item) => [keyOf(item), item]));
  for (const [key, value] of changed) next = put(next, key, value);
  return next;
};
