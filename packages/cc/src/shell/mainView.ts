import type { Job, PlaneRow } from "@bitplane/protocol/schema";
import { Option, Schema } from "effect";
import type { DaemonStateData, WatchedLog } from "../state/DaemonState";
import type { SelectedPlane } from "../state/UiState";
import type { GatewayView } from "./gatewayView";

/** What the main area shows, by priority: the gateway, bp's status, then the selected plane. */
export type MainView =
  | { readonly screen: "connecting" }
  | { readonly screen: "gatewayFailed"; readonly message: string }
  | { readonly screen: "bpUnavailable"; readonly reason: string }
  | { readonly screen: "gitMissing"; readonly hostId: string; readonly message: string }
  | { readonly screen: "listFailed"; readonly hostId: string; readonly message: string }
  | { readonly screen: "noPlanes"; readonly planesDir: string }
  | { readonly screen: "planesDirMissing"; readonly planesDir: string }
  | { readonly screen: "selectPlane" }
  | ({ readonly screen: "loading" } & SelectedPlane)
  | ({ readonly screen: "creating" } & SelectedPlane & CreateView)
  | ({ readonly screen: "createFailed" } & SelectedPlane & CreateView)
  | ({ readonly screen: "gone" } & SelectedPlane)
  | ({ readonly screen: "noSessions" } & SelectedPlane)
  | ({ readonly screen: "tabs" } & SelectedPlane);

export interface CreateView {
  readonly job: Job;
  /** The index in CREATE_PHASES of the furthest phase the job started; -1 before any. */
  readonly phase: number;
  /** The job's log, once it's watched. */
  readonly log: string | undefined;
  readonly startedBy: string;
  readonly envelope: Envelope | undefined;
}

/** bp's error envelope, as far as cc shows it. */
export type Envelope = typeof Envelope.Type;

export const CREATE_PHASES = [
  { phase: "fetching", label: "Fetching" },
  { phase: "addingWorktrees", label: "Adding members" },
  { phase: "runningScripts", label: "Running scripts" },
] as const;

export function mainView({
  gateway,
  daemons,
  selected,
}: {
  gateway: GatewayView;
  /** Each host's daemon state, in the gateway's host order. */
  daemons: ReadonlyMap<string, DaemonStateData | undefined>;
  selected: SelectedPlane | null;
}): MainView {
  if (gateway.kind === "connecting") return { screen: "connecting" };
  if (gateway.kind === "failed") return { screen: "gatewayFailed", message: gateway.message };

  const statuses = [...daemons].flatMap(([hostId, data]) =>
    data?.planes ? [{ hostId, data, status: planeStatus(data) }] : [],
  );
  const ready = statuses.filter((s) => s.status.kind === "ready");
  const primary = statuses[0];
  if (ready.length === 0 && primary) {
    const { hostId, status } = primary;
    if (status.kind === "unavailable") return { screen: "bpUnavailable", reason: status.reason };
    if (status.kind === "gitMissing" || status.kind === "listFailed")
      return { screen: status.kind, hostId, message: status.message };
  }

  if (selected === null) {
    const first = ready[0];
    const empty = first !== undefined && ready.every(({ data }) => rows(data).length === 0);
    if (!empty || first.data.planes?.kind !== "listed") return { screen: "selectPlane" };
    const { planesDir, planesDirExists } = first.data.planes.model;
    return { screen: planesDirExists ? "noPlanes" : "planesDirMissing", planesDir };
  }

  const data = daemons.get(selected.hostId);
  if (data?.planes === undefined || data.sessions === undefined || data.jobs === undefined)
    return { screen: "loading", ...selected };
  const row = rows(data).find((r) => r.id === selected.planeId);
  const job = createJob(data, selected.planeId);
  if (job && (job.status.state === "running" || row === undefined)) {
    const create = createView(job, data);
    return {
      screen: FAILED.has(job.status.state) ? "createFailed" : "creating",
      ...selected,
      ...create,
    };
  }
  const sessions = [...data.sessions.values(), ...(data.adjutant?.values() ?? [])].filter(
    (s) => s.plane === selected.planeId || s.root === selected.planeId,
  );
  if (sessions.length > 0) return { screen: "tabs", ...selected };
  return row === undefined || row.kind === "gone"
    ? { screen: "gone", ...selected }
    : { screen: "noSessions", ...selected };
}

/** The latest `plane.create` job for the plane on its host, if any is left undismissed. */
export function createJob(data: DaemonStateData, planeId: string): Job | undefined {
  let latest: Job | undefined;
  for (const job of data.jobs?.values() ?? []) {
    if (job.kind !== "plane.create" || createDetail(job).plane !== planeId) continue;
    if (!latest || job.startedAt >= latest.startedAt) latest = job;
  }
  return latest;
}

/** A watched job's log as one text, saying how many earlier lines the daemon's cap dropped. */
export function logText(log: WatchedLog): string {
  return (
    log.dropped > 0 ? [`[${log.dropped} earlier lines dropped]`, ...log.lines] : log.lines
  ).join("\n");
}

/** bp's error envelope on a create job, once bp refused. */
export const createEnvelope = (job: Job) => decodeEnvelope(createDetail(job).envelope);

const FAILED = new Set<Job["status"]["state"]>(["nothingCreated", "partial", "failed", "unknown"]);

type PlaneStatus =
  | { readonly kind: "loading" | "ready" }
  | { readonly kind: "unavailable"; readonly reason: string }
  | { readonly kind: "gitMissing" | "listFailed"; readonly message: string };

function planeStatus(data: DaemonStateData): PlaneStatus {
  const planes = data.planes;
  if (planes === undefined) return { kind: "loading" };
  if (planes.kind === "unavailable") return planes;
  const { listError, refreshedAt } = planes.model;
  if (listError) {
    const envelope = decodeEnvelope(listError.envelope);
    return envelope?.error === "git_missing"
      ? { kind: "gitMissing", message: envelope.message }
      : { kind: "listFailed", message: listError.message };
  }
  return { kind: refreshedAt == null ? "loading" : "ready" };
}

// The rows the sidebar can show; the daemon keeps gone planes until it restarts.
function rows(data: DaemonStateData): readonly PlaneRow[] {
  return data.planes?.kind === "listed"
    ? data.planes.model.planes.filter((r) => r.kind !== "unknown")
    : [];
}

function createView(job: Job, data: DaemonStateData): CreateView {
  const log = data.jobLog?.job === job.id ? data.jobLog : undefined;
  return {
    job,
    phase: CREATE_PHASES.findIndex((p) => p.phase === job.phase),
    log: log && logText(log),
    startedBy: `${job.startedBy.name} ${job.startedBy.version}`,
    envelope: createEnvelope(job),
  };
}

const CreateDetail = Schema.Struct({
  plane: Schema.optional(Schema.NullOr(Schema.String)),
  envelope: Schema.optional(Schema.Unknown),
});

const createDetail = (job: Job) =>
  Option.getOrElse(Schema.decodeUnknownOption(CreateDetail)(job.detail), () => ({
    plane: undefined,
    envelope: undefined,
  }));

const Envelope = Schema.Struct({
  error: Schema.String,
  message: Schema.String,
  problems: Schema.Array(
    Schema.Struct({ subject: Schema.NullOr(Schema.String), message: Schema.String }),
  ),
  remedy: Schema.NullOr(Schema.String),
});

const decodeEnvelope = (value: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Envelope)(value));
