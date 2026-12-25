import type { Agent, AgentKindStatus, Session } from "@bitplane/protocol/schema";
import type { PlaneTab } from "@bitplane/ui/patterns";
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
  // Set when the sessions name a plane; otherwise the root stands in for it.
  readonly plane: string | null;
  readonly tabs: readonly PlaneTab[];
}

// A host's sessions grouped by plane, a session outside any plane under its root;
// nothing until the daemon's state loads.
export function daemonView<E>(result: AsyncResult.AsyncResult<DaemonStateData, E>): DaemonView {
  if (!AsyncResult.isSuccess(result)) return EMPTY;
  const { sessions, kinds, agents } = result.value;

  const planes = new Map<string, PlaneView>();
  for (const session of [...(sessions?.values() ?? [])].sort((a, b) => a.seq - b.seq)) {
    const id = session.plane ?? session.root;
    const plane = planes.get(id) ?? { id, root: session.root, plane: session.plane, tabs: [] };
    planes.set(id, { ...plane, tabs: [...plane.tabs, tabView(session)] });
  }
  return {
    planes: [...planes.values()],
    kinds: [...(kinds?.values() ?? [])],
    agents: [...(agents?.values() ?? [])],
  };
}

const EMPTY: DaemonView = { planes: [], kinds: [], agents: [] };

function tabView(session: Session): PlaneTab {
  return {
    id: session.id,
    label: session.name ?? session.title ?? session.foreground ?? "shell",
    kind: session.agent?.kind ?? null,
  };
}
