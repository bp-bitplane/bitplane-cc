import type { Agent, AgentKindStatus, PlanesModel, Session } from "@bitplane/protocol/schema";
import type { PlaneKind, PlaneTab } from "@bitplane/ui/patterns";
import { AsyncResult } from "effect/reactivity";
import type { DaemonStateData } from "../state/DaemonState";

export interface DaemonView {
  readonly planes: readonly PlaneView[];
  readonly kinds: readonly AgentKindStatus[];
  readonly agents: readonly Agent[];
}

export interface PlaneView {
  readonly id: string;
  // Where its sessions run; a new one opens there too.
  readonly root: string;
  // The plane's id on its host; null for a root outside every plane.
  readonly plane: string | null;
  readonly kind: PlaneKind;
  readonly findings: readonly string[];
  readonly tabs: readonly TabView[];
}

export interface TabView extends PlaneTab {
  readonly seq: number;
  // When its session last replied, in epoch ms; 0 for never.
  readonly lastActiveAt: number;
}

// A host's planes from its last `bp list`, by id, each with its sessions in creation order;
// a session outside every listed plane goes under its root. Nothing until the state loads,
// nor while the host has none.
export function daemonView<E>(
  result: AsyncResult.AsyncResult<DaemonStateData | undefined, E>,
): DaemonView {
  if (!AsyncResult.isSuccess(result) || result.value === undefined) return EMPTY;
  const { sessions, kinds, agents, planes: list } = result.value;
  const listed = list?.kind === "listed" ? list.model.planes : [];
  const ordered = [...(sessions?.values() ?? [])].sort((a, b) => a.seq - b.seq);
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
      tabs: [],
    };
    planes.set(id, { ...plane, tabs: [...plane.tabs, tabView(session)] });
  }
  return {
    planes: [...planes.values()],
    kinds: [...(kinds?.values() ?? [])],
    agents: [...(agents?.values() ?? [])],
  };
}

const KINDS: Record<PlanesModel["planes"][number]["kind"], PlaneKind | undefined> = {
  plane: "ready",
  draft: "draft",
  gone: "gone",
  unknown: undefined,
};

const EMPTY: DaemonView = { planes: [], kinds: [], agents: [] };

function tabView(session: Session): TabView {
  return {
    id: session.id,
    label: session.name ?? session.title ?? session.foreground ?? "shell",
    kind: session.agent?.kind ?? null,
    seq: session.seq,
    lastActiveAt: session.lastActiveAt,
  };
}
