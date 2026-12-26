import type {
  Agent,
  AgentKindStatus,
  AgentListResult,
  HelloResult,
  Job,
  JobLog,
  PlaneCreateDraftParams,
  PlaneCreateParams,
  PlaneDispatchParams,
  PlanesModel,
  Session,
  SessionOpenParams,
  SessionRef,
  SessionRenameParams,
} from "@bitplane/protocol/schema";
import { Effect, Ref, Schema, Semaphore, Stream, SubscriptionRef } from "effect";
import type { Answer } from "../adjutant/record";
import { type AdjutantSession, adjutantSupport } from "../clients/adjutant";
import { type DaemonClient, makeDaemonClient } from "../clients/DaemonClient";
import type { Params } from "../clients/rpcMethods";
import {
  type FileTarget,
  isFolder,
  loadFileContents,
  loadFileDiff,
  loadFileText,
} from "../file-tab/fileContents";
import { makeAttachments } from "./Attachments";
import { makeBackoff } from "./backoff";
import { makeConversations } from "./Conversations";
import type { FileRef } from "./fileTabs";
import { makePlaneTools } from "./PlaneTools";

// What a daemon holds; each collection is undefined until its first list loads.
export type DaemonStateData = Loaded & {
  // The current connection's hello; undefined while the daemon isn't connected.
  hello: HelloResult | undefined;
  // Undefined until the planes first load.
  planes: PlaneList | undefined;
  // The watched job's log, from its backlog on; undefined while no job is watched.
  jobLog: WatchedLog | undefined;
};

// The plane module is off (`reason` names the fix), or the daemon's last `bp list`.
// The model's `listError` and `planesDirExists` say whether that list failed and why.
export type PlaneList =
  | { readonly kind: "unavailable"; readonly reason: string }
  | { readonly kind: "listed"; readonly model: PlanesModel };

export type WatchedLog = {
  readonly job: string;
  readonly lines: readonly string[];
  // How many earlier lines the daemon's capped log evicted.
  readonly dropped: number;
};

export type DaemonState = Effect.Success<ReturnType<typeof makeDaemonState>>;

// The host's daemon isn't connected right now.
export class NotConnected extends Schema.TaggedError<NotConnected>()("NotConnected", {
  hostId: Schema.String,
}) {}

export const makeDaemonState = (hostId: string) =>
  Effect.gen(function* () {
    const ref = yield* SubscriptionRef.make<DaemonStateData>({
      hello: undefined,
      sessions: undefined,
      agents: undefined,
      kinds: undefined,
      jobs: undefined,
      planes: undefined,
      jobLog: undefined,
      adjutant: undefined,
    });
    // The current connection's client, for calls.
    const client = yield* Ref.make<DaemonClient | undefined>(undefined);

    // The job whose log to follow, across connections: `job.watch` scopes the
    // log per connection, so each pass watches it again.
    const watched = yield* Ref.make<string | null>(null);
    // Orders each `job.watch` with the reset of the log it refills.
    const watchLock = yield* Semaphore.make(1);
    const sendWatch = (daemon: DaemonClient, job: string | null) =>
      Effect.andThen(
        SubscriptionRef.update(ref, (data) => ({
          ...data,
          jobLog: job === null ? undefined : { job, lines: [], dropped: 0 },
        })),
        daemon.job.watch({ jobs: job === null ? [] : [job] }),
      );

    // The sessions' terminals, reopened on every connection.
    const attachments = yield* makeAttachments;

    // The shown plane's git status and files, read and watched again on every connection.
    const planeTools = yield* makePlaneTools;

    // The conversations of shown Adjutant tabs, attached again on every connection.
    const conversations = yield* makeConversations;

    // Counts failures and drops since the state last loaded.
    const backoff = yield* makeBackoff;

    // One pass per connection; its scope closes the connection when the pass ends.
    const pass = Effect.scoped(
      Effect.gen(function* () {
        const daemon = yield* makeDaemonClient(hostId);
        yield* attachments.connect(daemon);
        yield* planeTools.connect(daemon);
        const adjutant = adjutantSupport(daemon.hello).on;
        if (adjutant) yield* conversations.connect(daemon);
        yield* SubscriptionRef.update(ref, (data) => ({ ...data, hello: daemon.hello }));
        yield* Effect.addFinalizer(() =>
          Effect.andThen(
            Ref.set(client, undefined),
            SubscriptionRef.update(ref, (data) => ({ ...data, hello: undefined })),
          ),
        );

        // Subscribed before the lists, so no change after their replies is missed.
        const planeEvents = Stream.map(yield* daemon.plane.changed, (params) => ({
          method: "plane.changed" as const,
          params,
        }));
        const logEvents = Stream.map(yield* daemon.job.log, (params) => ({
          method: "job.log" as const,
          params,
        }));
        const events = (yield* daemon.session.events).pipe(
          Stream.merge(yield* daemon.agent.events),
          Stream.merge(yield* daemon.job.events),
          Stream.merge(yield* daemon.adjutant.events),
          Stream.merge(planeEvents),
          Stream.merge(logEvents),
        );

        // Past the subscriptions, so the backlog of a watch sent from here on is seen.
        yield* watchLock.withPermit(
          Effect.gen(function* () {
            yield* Ref.set(client, daemon);
            const job = yield* Ref.get(watched);
            if (job !== null) yield* sendWatch(daemon, job);
          }),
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
            case "job.changed":
              return change("jobs", event.params.job.id, event.params.job);
            case "job.removed":
              return change("jobs", event.params.job);
            case "adjutant.changed":
              return change("adjutant", event.params.session.id, event.params.session);
            case "adjutant.removed":
              return change("adjutant", event.params.session);
            case "job.log":
              return SubscriptionRef.update(ref, (data) => ({
                ...data,
                jobLog: appendLog(data.jobLog, event.params),
              }));
            case "plane.changed": {
              // Each change carries every plane.
              const planes = { kind: "listed", model: event.params } as const;
              if (pending) pending.planes = planes;
              return SubscriptionRef.update(ref, (data) => ({ ...data, planes }));
            }
          }
        };

        const planeModule = daemon.hello.capabilities.find((c) => c.module === "plane");
        const listPlanes: Effect.Effect<
          PlaneList,
          Effect.Error<typeof daemon.plane.list>
        > = planeModule?.available === false
          ? Effect.succeed({
              kind: "unavailable",
              reason: planeModule.reason ?? "the daemon gave no reason",
            })
          : daemon.plane.list.pipe(
              Effect.map((model) => ({ kind: "listed", model }) as const),
              Effect.catchTag("RpcError", (error) =>
                Effect.succeed({ kind: "unavailable", reason: error.message } as const),
              ),
            );

        const load = Effect.gen(function* () {
          const [{ sessions }, { agents, kinds }, { jobs }, planes, watched] = yield* Effect.all(
            [
              daemon.session.list,
              daemon.agent.list.pipe(Effect.catchTag("RpcError", noAgents)),
              daemon.job.list,
              listPlanes,
              adjutant ? daemon.adjutant.watch : Effect.succeed({ sessions: [] }),
            ],
            { concurrency: "unbounded" },
          );
          const changed = pending ?? noneChanged();
          pending = undefined;
          yield* SubscriptionRef.update(ref, (data) => ({
            ...data,
            sessions: merge(sessions, (s) => s.id, changed.sessions),
            agents: merge(agents, (a) => a.agentSession, changed.agents),
            kinds: merge(kinds, (k) => k.kind, changed.kinds),
            jobs: merge(jobs, (j) => j.id, changed.jobs),
            planes: changed.planes ?? planes,
            adjutant: merge(watched.sessions, (s) => s.id, changed.adjutant),
          }));
          yield* backoff.reset;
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
          yield* backoff.wait;
        }),
      ),
    );

    // Runs `call` on the connected daemon.
    const connected = <A, E>(
      call: (daemon: DaemonClient) => Effect.Effect<A, E>,
    ): Effect.Effect<A, E | NotConnected> =>
      Effect.gen(function* () {
        const daemon = yield* Ref.get(client);
        if (daemon === undefined) return yield* new NotConnected({ hostId });
        return yield* call(daemon);
      });

    // The session ones reach `ref` through their events.
    const openSession = (params: Params<typeof SessionOpenParams>) =>
      connected((daemon) => Effect.map(daemon.session.open(params), (r) => r.session));

    const closeSession = (params: Params<typeof SessionRef>) =>
      connected((daemon) => daemon.session.close(params));

    const renameSession = (params: Params<typeof SessionRenameParams>) =>
      connected((daemon) => Effect.map(daemon.session.rename(params), (r) => r.session));

    const restartSession = (params: Params<typeof SessionRef>) =>
      connected((daemon) => Effect.map(daemon.session.restart(params), (r) => r.session));

    // Whether closing the session would interrupt something running in it.
    const sessionBusy = (params: Params<typeof SessionRef>) =>
      connected((daemon) => daemon.session.busy(params));

    // Runs `bp list` again; its answer comes as `plane.changed`.
    const refreshPlanes = connected((daemon) => daemon.plane.refresh);

    const planeProjects = connected((daemon) =>
      Effect.map(daemon.plane.projects, (r) => r.projects),
    );

    // Starts the job that creates the plane, and returns its id.
    const createPlane = (params: Params<typeof PlaneCreateParams>) =>
      connected((daemon) => Effect.map(daemon.plane.create(params), (r) => r.job));

    const createDraft = (params: Params<typeof PlaneCreateDraftParams>) =>
      connected((daemon) => daemon.plane.createDraft(params));

    // bp's `Response` to one `Request`.
    const dispatchPlane = (params: Params<typeof PlaneDispatchParams>) =>
      connected((daemon) => Effect.map(daemon.plane.dispatch(params), (r) => r.response));

    // Follows `job`'s log in `jobLog`, or stops following with null. While the
    // daemon isn't connected it only records the job, which the next connection watches.
    const watchJob = (job: string | null) =>
      watchLock.withPermit(
        Effect.gen(function* () {
          if ((yield* Ref.getAndSet(watched, job)) === job) return;
          const daemon = yield* Ref.get(client);
          if (daemon === undefined)
            return yield* SubscriptionRef.update(ref, (data) => ({ ...data, jobLog: undefined }));
          yield* sendWatch(daemon, job);
        }),
      );

    // Interrupts a running job; it ends with its final `job.changed`.
    const cancelJob = (job: string) => connected((daemon) => daemon.job.cancel({ job }));

    const dismissJob = (job: string) => connected((daemon) => daemon.job.dismiss({ job }));

    // The Adjutant sessions; what they change comes back through events.
    const openAdjutant = (params: { root: string; plane?: string; kind: string }) =>
      connected((daemon) => Effect.map(daemon.adjutant.open(params), (r) => r.session));

    const closeAdjutant = (params: { session: string }) =>
      connected((daemon) => daemon.adjutant.close(params));

    const sendAdjutant = (params: Parameters<DaemonClient["adjutant"]["send"]>[0]) =>
      connected((daemon) => daemon.adjutant.send(params));

    const stopAdjutant = (params: { session: string }) =>
      connected((daemon) => daemon.adjutant.stop(params));

    const answerAdjutant = (params: { session: string; ask: string; answer: Answer }) =>
      connected((daemon) => daemon.adjutant.answer(params));

    // A file tab's reads; see fileContents.
    const fileDiff = (target: FileTarget, file: FileRef, force: boolean) =>
      connected((daemon) => loadFileDiff(daemon, target, file, { force }));

    const fileText = (root: string, path: string) =>
      connected((daemon) => loadFileText(daemon, root, path));

    const fileContents = (target: FileTarget, file: FileRef) =>
      connected((daemon) => loadFileContents(daemon, target, file));

    const fileIsFolder = (root: string, path: string) =>
      connected((daemon) => isFolder(daemon, root, path));

    return {
      ref,
      // Ends the wait before the next reconnect, and the backoff with it.
      retryNow: backoff.retryNow,
      attachments,
      planeTools,
      conversations,
      openAdjutant,
      closeAdjutant,
      sendAdjutant,
      stopAdjutant,
      answerAdjutant,
      openSession,
      closeSession,
      renameSession,
      restartSession,
      sessionBusy,
      refreshPlanes,
      planeProjects,
      createPlane,
      createDraft,
      dispatchPlane,
      watchJob,
      cancelJob,
      dismissJob,
      fileDiff,
      fileText,
      fileContents,
      fileIsFolder,
    };
  });

type Keyed<A> = ReadonlyMap<string, A>;

type Collections = {
  sessions: Session;
  agents: Agent;
  kinds: AgentKindStatus;
  jobs: Job;
  // The open Adjutant sessions; none while the daemon has no adjutant module cc knows.
  adjutant: AdjutantSession;
};

type Loaded = { [K in keyof Collections]: Keyed<Collections[K]> | undefined };

// The latest value an event gave each key, undefined once removed, and the last planes.
type Pending = { [K in keyof Collections]: Map<string, Collections[K] | undefined> } & {
  planes?: PlaneList;
};

const noneChanged = (): Pending => ({
  sessions: new Map(),
  agents: new Map(),
  kinds: new Map(),
  jobs: new Map(),
  adjutant: new Map(),
});

// A daemon without the agent module has no agents to list.
const noAgents = (): Effect.Effect<AgentListResult> => Effect.succeed({ agents: [], kinds: [] });

// `log` with the lines of `event` added, when they are its job's.
const appendLog = (log: WatchedLog | undefined, event: JobLog): WatchedLog | undefined =>
  log?.job === event.job
    ? {
        job: log.job,
        lines: [...log.lines, ...event.lines],
        dropped: log.dropped + (event.dropped ?? 0),
      }
    : log;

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
