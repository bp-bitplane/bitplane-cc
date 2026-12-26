import type {
  Agent,
  Capability,
  GatewayHost,
  Job,
  PlaneRow,
  PlanesModel,
  Session,
} from "@bitplane/protocol/schema";
import type { AdjutantSession } from "../clients/adjutant";
import type { DaemonStateData } from "../state/DaemonState";

/** A loaded daemon state holding what is given, and nothing else. */
export function daemonData({
  sessions = [],
  agents = [],
  jobs = [],
  planes,
  capabilities = [],
  jobLog,
  adjutant = [],
}: {
  sessions?: Session[];
  agents?: Agent[];
  jobs?: Job[];
  planes?: DaemonStateData["planes"];
  capabilities?: (Pick<Capability, "module" | "available"> & {
    reason?: string;
    info?: unknown;
  })[];
  jobLog?: DaemonStateData["jobLog"];
  adjutant?: AdjutantSession[];
} = {}): DaemonStateData {
  return {
    hello: {
      protocolVersion: 1,
      daemon: { version: "1.0.0" },
      capabilities: capabilities.map((c) => ({ reason: null, info: null, ...c })),
    } as unknown as DaemonStateData["hello"],
    sessions: new Map(sessions.map((s) => [s.id, s])),
    agents: new Map(agents.map((a) => [a.agentSession, a])),
    kinds: new Map(),
    jobs: new Map(jobs.map((j) => [j.id, j])),
    planes: planes ?? listed([]),
    jobLog,
    adjutant: new Map(adjutant.map((s) => [s.id, s])),
  };
}

export function listed(rows: PlaneRow[], extra: Partial<PlanesModel> = {}) {
  return {
    kind: "listed",
    model: {
      planesDir: "/planes",
      planesDirExists: true,
      listError: null,
      refreshedAt: 1,
      planes: rows,
      ...extra,
    },
  } as const;
}

export const row = (id: string, kind: PlaneRow["kind"] = "plane"): PlaneRow => ({
  id,
  kind,
  root: `/planes/${id}`,
  findings: [],
  members: [],
});

export const session = (id: string, seq: number, plane: string | null): Session => ({
  id,
  seq,
  root: plane ? `/planes/${plane}` : "/work",
  attachments: 0,
  size: { cols: 80, rows: 24 },
  status: { state: "running" },
  agent: null,
  foreground: null,
  lastActiveAt: 0,
  name: null,
  plane,
  rootGone: false,
  title: null,
});

export const adjutantSession = (
  id: string,
  seq: number,
  plane: string,
  extra: Partial<AdjutantSession> = {},
): AdjutantSession => ({
  id,
  kind: "claude",
  agentSession: `a-${id}`,
  root: `/planes/${plane}`,
  plane,
  name: null,
  seq,
  lastActiveAt: 0,
  state: "idle",
  background: 0,
  settings: {},
  notices: [],
  ...extra,
});

export const agent = (session: string, extra: Partial<Agent> = {}): Agent => ({
  kind: "claude",
  agentSession: `a-${session}`,
  session,
  cwd: "/work",
  state: { kind: "idle" },
  tracking: "hooks",
  name: null,
  lastError: null,
  runBy: null,
  ...(extra as object),
});

export const createJob = (id: string, plane: string, extra: Partial<Job> = {}): Job => ({
  id,
  kind: "plane.create",
  status: { state: "running" },
  phase: "addingWorktrees",
  startedBy: { name: "cc", version: "0.1.0" },
  startedAt: 1,
  detail: { plane },
  finishedAt: null,
  ...(extra as object),
});

export const host = (
  id: string,
  status: GatewayHost["status"] = { state: "ready" },
  extra: Partial<GatewayHost> = {},
): GatewayHost => ({
  id,
  run: "gateway",
  transport: id === "local" ? "local" : "system",
  status,
  icon: null,
  savedIcon: null,
  ...(extra as object),
});
