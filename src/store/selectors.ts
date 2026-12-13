import type { AgentInfo, AgentKindInfo, SessionInfo } from "../ipc";
import { type FileTab, fileTabKey } from "../tabs/fileTabs";
import { findHost, hostId, ownLocalHost, planeHostId } from "./hosts";
import type { ShownPlane, State, TabId } from "./store";

export function findPlane(state: Pick<State, "planes">, planeId: string): ShownPlane | undefined {
  return state.planes.planes.find((p) => p.id === planeId);
}

/** The host a plane is on, as a host id: from its key, else from its row. */
export function hostIdOfPlane(state: Pick<State, "planes">, planeId: string): string | null {
  const fromKey = planeHostId(planeId);
  if (fromKey !== null) return fromKey;
  const row = findPlane(state, planeId);
  return row ? hostId(row.host) : null;
}

/** The host of the plane on screen, else cc's own machine. */
export function shownHostId(
  state: Pick<State, "planes" | "gateways" | "selectedPlaneId">,
): string | null {
  const planeId = state.selectedPlaneId;
  const host = planeId !== null ? hostIdOfPlane(state, planeId) : null;
  if (host !== null) return host;
  const local = ownLocalHost(state.gateways);
  return local ? hostId(local) : null;
}

/**
 * Whether the plane's files are on this disk, so the editor hand-off is
 * offered: a local instance on a loopback gateway. A host this cc doesn't
 * list yet counts as this machine.
 */
export function onThisMachine(state: Pick<State, "planes" | "gateways">, planeId: string): boolean {
  const host = hostIdOfPlane(state, planeId);
  const found = host !== null ? findHost(state.gateways, host) : undefined;
  return found ? found.host.onThisMachine : true;
}

/** Why "Open in VS Code" is off for a plane on another machine. */
export const NOT_ON_THIS_MACHINE = "Only planes on this machine open in VS Code";

const NO_KINDS: AgentKindInfo[] = [];

/** The agent kinds the plane's host can launch. */
export function agentKindsOf(
  state: Pick<State, "planes" | "agentKinds">,
  planeId: string,
): AgentKindInfo[] {
  const host = hostIdOfPlane(state, planeId);
  return (host !== null ? state.agentKinds[host] : undefined) ?? NO_KINDS;
}

/** A plane's tabs, in creation order. */
export function sessionsOf(state: Pick<State, "sessions">, planeId: string): SessionInfo[] {
  return Object.values(state.sessions)
    .filter((s) => s.planeId === planeId)
    .sort((a, b) => a.seq - b.seq);
}

const NO_FILE_TABS: FileTab[] = [];

export function fileTabsOf(state: Pick<State, "fileTabs">, planeId: string): FileTab[] {
  return state.fileTabs[planeId] ?? NO_FILE_TABS;
}

type Tabs = Pick<State, "sessions" | "fileTabs" | "activeTab">;

/** A plane's Tabs: Session tabs in creation order, then File tabs. */
export function tabsOf(state: Omit<Tabs, "activeTab">, planeId: string): TabId[] {
  return [
    ...sessionsOf(state, planeId).map((s) => s.id),
    ...fileTabsOf(state, planeId).map(fileTabKey),
  ];
}

/** The plane's active Tab, else its first one. */
export function activeTabId(state: Tabs, planeId: string | null): TabId | undefined {
  if (!planeId) return undefined;
  const tabs = tabsOf(state, planeId);
  const active = state.activeTab[planeId];
  return active !== undefined && tabs.includes(active) ? active : tabs[0];
}

/** `undefined` also while a File tab is active. */
export function activeSession(state: Tabs, planeId: string | null): SessionInfo | undefined {
  const id = activeTabId(state, planeId);
  return typeof id === "number" ? state.sessions[id] : undefined;
}

export function activeFileTab(state: Tabs, planeId: string | null): FileTab | undefined {
  const id = activeTabId(state, planeId);
  if (!planeId || typeof id !== "string") return undefined;
  return fileTabsOf(state, planeId).find((tab) => fileTabKey(tab) === id);
}

/** The plane tools show: the active tab's, else the Sidebar selection's. */
export function shownPlaneId(state: Tabs & Pick<State, "selectedPlaneId">) {
  return activeSession(state, state.selectedPlaneId)?.planeId ?? state.selectedPlaneId;
}

/** The tab's agent: the one running in it, else the last one that did. */
export function agentOf(state: Pick<State, "agents">, session: SessionInfo): AgentInfo | undefined {
  const agents = Object.values(state.agents).filter((a) => a.session === session.key);
  return agents.find((a) => a.state.kind !== "exited") ?? agents[0];
}

/**
 * Whether restarting the tab resumes an agent session. Sessions carry no link
 * on the wire; the daemon lists the linked agent with the tab (ADR 0031).
 */
export function hasAgentLink(state: Pick<State, "agents">, session: SessionInfo): boolean {
  return Object.values(state.agents).some((a) => a.session === session.key);
}

/** The tab a live agent session runs in. */
export function sessionOfAgent(
  state: Pick<State, "agents" | "sessions">,
  agentSession: string,
): SessionInfo | undefined {
  const agent = state.agents[agentSession];
  if (!agent || agent.state.kind === "exited" || agent.session === null) return undefined;
  return Object.values(state.sessions).find((s) => s.key === agent.session);
}

/** Exited agents whose tab is gone, each with the plane its cwd is in. */
export function resumableAgents(
  state: Pick<State, "agents" | "planes">,
): { agent: AgentInfo; planeId: string }[] {
  return Object.values(state.agents).flatMap((agent) => {
    if (agent.state.kind !== "exited" || agent.session !== null) return [];
    const plane = state.planes.planes.find(
      (p) =>
        (p.kind === "plane" || p.kind === "draft") &&
        (agent.cwd === p.directory || agent.cwd.startsWith(`${p.directory}/`)),
    );
    return plane ? [{ agent, planeId: plane.id }] : [];
  });
}

/** What a tab's agent is doing, in words; `null` for a state this build doesn't know. */
export function agentStateLabel(agent: AgentInfo): string | null {
  switch (agent.state.kind) {
    case "idle":
      return "idle";
    case "busy":
      return "busy";
    case "waiting":
      return agent.state.reason === "permission"
        ? "waiting for permission"
        : agent.state.reason === "input"
          ? "waiting for input"
          : "waiting";
    case "resuming":
      return "resuming";
    case "exited":
      return "exited";
    default:
      return null;
  }
}

/** `N · title`, N being the tab's position (spec §4.2). */
export function tabLabel(session: SessionInfo, position: number): string {
  return `${position} · ${sessionTitle(session)}`;
}

/** The tab's label with the program's title beside a named tab's name. */
export function tabTooltip(session: SessionInfo, position: number): string {
  const title = programTitle(session);
  return title ? `${tabLabel(session, position)} — ${title}` : tabLabel(session, position);
}

/** The user's name for the tab, else the program's title, else the shell. */
export function sessionTitle(session: SessionInfo): string {
  return session.name ?? session.title ?? session.shellName;
}

/** The program's title, shown beside a named tab's name. */
export function programTitle(session: SessionInfo): string | null {
  return session.name !== null && session.title !== session.name ? session.title : null;
}

export function isExpanded(state: Pick<State, "sessions" | "collapsed">, planeId: string): boolean {
  return sessionsOf(state, planeId).length > 0 && !state.collapsed[planeId];
}
