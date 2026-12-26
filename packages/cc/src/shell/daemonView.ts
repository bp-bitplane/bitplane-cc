import type { Agent, AgentKindStatus, PlanesModel, Session } from "@bitplane/protocol/schema";
import type { AgentState, PlaneKind, PlaneTab } from "@bitplane/ui/patterns";
import { AsyncResult } from "effect/reactivity";
import { type AdjutantSession, type AdjutantSupport, adjutantSupport } from "../clients/adjutant";
import type { DaemonStateData } from "../state/DaemonState";

export interface DaemonView {
  readonly planes: readonly PlaneView[];
  readonly kinds: readonly AgentKindStatus[];
  readonly agents: readonly Agent[];
  readonly adjutant: AdjutantSupport;
}

export interface PlaneView {
  readonly id: string;
  // Where its sessions run; a new one opens there too.
  readonly root: string;
  // The plane's id on its host; null for a root outside every plane.
  readonly plane: string | null;
  readonly kind: PlaneKind;
  readonly findings: readonly string[];
  // Its members' worktrees, absolute.
  readonly members: readonly string[];
  readonly tabs: readonly TabView[];
}

export interface TabView extends PlaneTab {
  // The user's name for it, set by renaming it.
  readonly name: string | null;
  // What it's called without a name: the program's title, else its foreground process.
  readonly program: string;
  readonly seq: number;
  // It is an Adjutant tab, whose id is that of an Adjutant session.
  readonly adjutant?: boolean;
  // When its session last replied, in epoch ms; 0 for never.
  readonly lastActiveAt: number;
}

// A session outside every listed plane goes under its root; nothing shows until the state
// loads.
export function daemonView<E>(
  result: AsyncResult.AsyncResult<DaemonStateData | undefined, E>,
): DaemonView {
  if (!AsyncResult.isSuccess(result) || result.value === undefined) return EMPTY;
  const { hello, sessions, kinds, agents, adjutant, planes: list } = result.value;
  const listed = list?.kind === "listed" ? list.model.planes : [];
  const ordered = [
    ...[...(sessions?.values() ?? [])].map((session) => ({
      root: session.root,
      plane: session.plane,
      tab: tabView(session, agents?.values() ?? []),
    })),
    ...[...(adjutant?.values() ?? [])].map((session) => ({
      root: session.root,
      plane: session.plane ?? null,
      tab: adjutantTabView(session),
    })),
  ].sort((a, b) => a.tab.seq - b.tab.seq);
  const withSessions = new Set(ordered.map((s) => s.plane));

  const planes = new Map<string, PlaneView>();
  for (const row of [...listed].sort((a, b) => a.id.localeCompare(b.id))) {
    const kind = KINDS[row.kind];
    // The daemon keeps a gone plane until it restarts; it shows while sessions are in it.
    if (kind === undefined || (kind === "gone" && !withSessions.has(row.id))) continue;
    planes.set(row.id, {
      id: row.id,
      root: row.root,
      plane: row.id,
      kind,
      findings: kind === "ready" ? row.findings : [],
      members: row.members.map((m) => m.path),
      tabs: [],
    });
  }
  for (const session of ordered) {
    const id = session.plane !== null && planes.has(session.plane) ? session.plane : session.root;
    const plane = planes.get(id) ?? {
      id,
      root: session.root,
      plane: null,
      kind: "ready",
      findings: [],
      members: [],
      tabs: [],
    };
    planes.set(id, { ...plane, tabs: [...plane.tabs, session.tab] });
  }
  return {
    planes: [...planes.values()],
    kinds: [...(kinds?.values() ?? [])],
    agents: [...(agents?.values() ?? [])],
    adjutant: adjutantSupport(hello),
  };
}

const KINDS: Record<PlanesModel["planes"][number]["kind"], PlaneKind | undefined> = {
  plane: "ready",
  draft: "draft",
  gone: "gone",
  unknown: undefined,
};

const EMPTY: DaemonView = { planes: [], kinds: [], agents: [], adjutant: { on: false } };

// A named tab shows the program's title beside its name; the badge is its agent's state.
function tabView(session: Session, agents: Iterable<Agent>): TabView {
  const name = session.name ?? null;
  const program = session.title ?? session.foreground ?? "shell";
  const suffix = name !== null && session.title !== name ? session.title : null;
  const agent = agentOf(agents, session.id);
  const agentLabel = agent ? agentStateLabel(agent.state) : null;
  return {
    id: session.id,
    label: name ?? program,
    name,
    program,
    ...(suffix ? { suffix } : {}),
    kind: session.agent?.kind ?? null,
    ...(agent && agentLabel !== null
      ? { agentState: agent.state.kind as AgentState, agentLabel }
      : {}),
    seq: session.seq,
    lastActiveAt: session.lastActiveAt,
  };
}

function adjutantTabView(session: AdjutantSession): TabView {
  const label = session.name ?? "New conversation";
  return {
    id: session.id,
    label,
    name: null,
    program: label,
    kind: session.kind,
    agentState: session.state,
    agentLabel: session.state === "waiting" ? "waiting for your answer" : session.state,
    seq: session.seq,
    adjutant: true,
    lastActiveAt: session.lastActiveAt,
  };
}

// The tab's agent: the one running in it, else the last one that did.
export function agentOf(agents: Iterable<Agent>, session: string): Agent | undefined {
  const own = [...agents].filter((a) => a.session === session);
  return own.find((a) => a.state.kind !== "exited") ?? own[0];
}

// What an agent is doing, in words; null for a state this build doesn't know.
function agentStateLabel(state: Agent["state"]): string | null {
  switch (state.kind) {
    case "waiting":
      return state.reason === "permission"
        ? "waiting for permission"
        : state.reason === "input"
          ? "waiting for input"
          : "waiting";
    case "unknown":
      return null;
    default:
      return state.kind;
  }
}
