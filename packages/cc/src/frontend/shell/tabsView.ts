import { agentKindName } from "@bitplane/ui/patterns";
import type { DaemonStateData } from "../../backend/state/DaemonState";
import { fileTabKey, type PlaneFileTabs } from "../state/fileTabs";
import type { UiStateData } from "../state/UiState";
import type { DaemonView, PlaneView, TabView } from "./daemonView";

// What the active tab's session shows where its terminal goes, and over it once its
// process ended: a shell's bar, or an agent's card.
export interface PaneView {
  readonly root: string;
  readonly end?: ShellEnd | AgentEnd;
}

export interface ShellEnd {
  readonly kind: "shell";
  readonly message: string;
  readonly failed: boolean;
  // Restarting it can't work: its plane or root is gone.
  readonly gone: boolean;
}

export interface AgentEnd {
  readonly kind: "agent";
  readonly title: string;
  readonly detail?: string;
  readonly error?: string;
  // Resume when an agent session ran in the tab, which restarting it resumes.
  readonly action: "Resume" | "Start again" | "Retry";
  readonly gone: boolean;
}

// The plane's tab on screen: the one last active there, else its first.
export function activeTabOf(plane: PlaneView, active: string | undefined): TabView | undefined {
  return plane.tabs.find((tab) => tab.id === active) ?? plane.tabs[0];
}

// The tab `delta` places from the active one, wrapping around.
export function tabAfter(
  plane: PlaneView,
  active: string | undefined,
  delta: number,
): TabView | undefined {
  const { tabs } = plane;
  if (tabs.length === 0) return undefined;
  const index = tabs.findIndex((tab) => tab.id === activeTabOf(plane, active)?.id);
  return tabs[(index + delta + tabs.length) % tabs.length];
}

// A plane's tab: one of its sessions, or one of its file tabs, which come after them.
export type PlaneTabRef =
  | { readonly kind: "session"; readonly id: string }
  | { readonly kind: "file"; readonly key: string };

// The plane's `position`th tab, counted from 1.
export function planeTabAt(
  plane: PlaneView,
  files: PlaneFileTabs,
  position: number,
): PlaneTabRef | undefined {
  return planeTabs(plane, files)[position - 1];
}

// The tab `delta` places from the active one, a file tab's or else a session's, wrapping around.
export function planeTabAfter(
  plane: PlaneView,
  files: PlaneFileTabs,
  activeSession: string | undefined,
  delta: number,
): PlaneTabRef | undefined {
  const tabs = planeTabs(plane, files);
  if (tabs.length === 0) return undefined;
  const session = activeTabOf(plane, activeSession)?.id;
  const index = tabs.findIndex((tab) =>
    files.active !== null
      ? tab.kind === "file" && tab.key === files.active
      : tab.kind === "session" && tab.id === session,
  );
  return tabs[(index + delta + tabs.length) % tabs.length];
}

// Where the active tab goes once `session` closes, when it's its plane's active tab: to the
// tab after it, else the one before; `session` null once it was the plane's last.
export function activeAfterClosing(
  daemon: DaemonView,
  active: UiStateData["activeTab"][string] | undefined,
  session: string,
): { readonly planeId: string; readonly session: string | null } | undefined {
  const plane = daemon.planes.find((p) => p.tabs.some((tab) => tab.id === session));
  if (!plane || activeTabOf(plane, active?.[plane.id])?.id !== session) return undefined;
  const index = plane.tabs.findIndex((tab) => tab.id === session);
  const remaining = plane.tabs.filter((tab) => tab.id !== session);
  const next = remaining[Math.min(index, remaining.length - 1)];
  return { planeId: plane.id, session: next?.id ?? null };
}

// The session's pane; a state this build doesn't know shows as running.
export function paneView(
  data: DaemonStateData | undefined,
  session: string,
  planeGone: boolean,
): PaneView | undefined {
  const found = data?.sessions?.get(session);
  if (!data || !found) return undefined;
  const { root, status, agent } = found;
  if (status.state === "running" || status.state === "unknown") return { root };
  const gone = planeGone || found.rootGone === true;
  const failed = status.state === "spawnFailed";
  if (agent) {
    const name = agentKindName(agent.kind);
    const linked = [...(data.agents?.values() ?? [])].some((a) => a.session === session);
    return {
      root,
      end: {
        kind: "agent",
        title: failed ? `${name} couldn't start` : `${name} exited`,
        ...(status.state === "exited" && status.code !== 0 && { detail: ` (code ${status.code})` }),
        ...(failed && { error: status.error }),
        action: failed ? "Retry" : linked ? "Resume" : "Start again",
        gone,
      },
    };
  }
  return {
    root,
    end: {
      kind: "shell",
      message: failed ? status.error : `[process exited with code ${status.code}]`,
      failed,
      gone,
    },
  };
}

const planeTabs = (plane: PlaneView, files: PlaneFileTabs): PlaneTabRef[] => [
  ...plane.tabs.map((tab) => ({ kind: "session" as const, id: tab.id })),
  ...files.tabs.map((tab) => ({ kind: "file" as const, key: fileTabKey(tab) })),
];
