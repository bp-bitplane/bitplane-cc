import type {
  Agent,
  AgentKindStatus,
  AgentListResult,
  PlanesModel,
  Session,
  SessionOpenParams,
} from "@bitplane/protocol/schema";
import { Effect, Ref, Schema, Stream, SubscriptionRef } from "effect";
import { type DaemonClient, makeDaemonClient } from "../clients/DaemonClient";
import type { Params } from "../clients/rpcMethods";
import { backoffDelay } from "./backoff";

// What a daemon holds; each is undefined until its first list loads.
export type DaemonStateData = Loaded & {
  // The daemon's last `bp list`; stays undefined while the plane module is off.
  planes: PlanesModel | undefined;
};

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
      planes: undefined,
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
        const planeEvents = Stream.map(yield* daemon.plane.changed, (params) => ({
          method: "plane.changed" as const,
          params,
        }));
        const events = (yield* daemon.session.events).pipe(
          Stream.merge(yield* daemon.agent.events),
          Stream.merge(planeEvents),
        );

        // What the events said while the lists were in flight, which is newer than the lists.
        let pending: Pending | undefined = noneChanged();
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
            data[field] === undefined
              ? data
              : { ...data, [field]: put(data[field] as Loaded[K], key, value) },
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
            case "plane.changed":
              // Each change carries every plane.
              if (pending) pending.planes = event.params;
              return SubscriptionRef.update(ref, (data) => ({ ...data, planes: event.params }));
          }
        };

        const load = Effect.gen(function* () {
          const [{ sessions }, { agents, kinds }, planes] = yield* Effect.all(
            [
              daemon.session.list,
              daemon.agent.list.pipe(Effect.catchTag("RpcError", noAgents)),
              daemon.plane.list.pipe(Effect.catchTag("RpcError", noPlanes)),
            ],
            { concurrency: "unbounded" },
          );
          const changed = pending ?? noneChanged();
          pending = undefined;
          yield* SubscriptionRef.set(ref, {
            sessions: merge(sessions, (s) => s.id, changed.sessions),
            agents: merge(agents, (a) => a.agentSession, changed.agents),
            kinds: merge(kinds, (k) => k.kind, changed.kinds),
            planes: changed.planes ?? planes,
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

type Loaded = { [K in keyof Collections]: Keyed<Collections[K]> | undefined };

// The latest value an event gave each key, undefined once removed, and the last planes.
type Pending = { [K in keyof Collections]: Map<string, Collections[K] | undefined> } & {
  planes?: PlanesModel;
};

const noneChanged = (): Pending => ({ sessions: new Map(), agents: new Map(), kinds: new Map() });

// A daemon without the agent module has no agents to list.
const noAgents = (): Effect.Effect<AgentListResult> => Effect.succeed({ agents: [], kinds: [] });

// A daemon without the plane module lists no planes.
const noPlanes = (error: unknown) =>
  Effect.as(Effect.logWarning("Couldn't list the planes", error), undefined);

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
