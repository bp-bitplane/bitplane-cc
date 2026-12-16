/**
 * The UI state that survives a relaunch. Tabs are saved by session
 * key: session ids start over with every launch. File tabs aren't restored
 * (ADR 0008), so an active one falls back to the plane's last session.
 */
import type { HostKey, SessionInfo } from "../ipc";
import type { FileTabKey } from "../tabs/fileTabs";
import { TOOLS, type Tool } from "../tool-bar/tools";
import { hostOfPlane, planeKey } from "./hosts";
import { sessionsOf } from "./selectors";
import type { DiffStyle, SidebarView, State } from "./store";

export const SAVE_DELAY_MS = 300;

export interface SavedUiState {
  selectedPlaneId: string | null;
  /** Plane id → the active session's key, or the active File tab. */
  activeTab: Record<string, string | { file: FileTabKey }>;
  collapsed: Record<string, boolean>;
  hostCollapsed: Record<string, boolean>;
  fontSize: number;
  toolPanel: { open: boolean; tool: Tool; width: number };
  sidebar: { width: number; view: SidebarView };
  fileTab: { diffStyle: DiffStyle };
}

export function toSaved(state: State): SavedUiState {
  const activeTab: SavedUiState["activeTab"] = {};
  for (const [planeId, id] of Object.entries(state.activeTab)) {
    if (typeof id === "string") {
      activeTab[planeId] = { file: id };
      continue;
    }
    const key = state.sessions[id]?.key;
    if (key) activeTab[planeId] = key;
  }
  return {
    selectedPlaneId: state.selectedPlaneId,
    activeTab,
    collapsed: state.collapsed,
    hostCollapsed: state.hostCollapsed,
    fontSize: state.fontSize,
    toolPanel: {
      open: state.toolPanelOpen,
      tool: state.activeTool,
      width: state.toolPanelWidth,
    },
    sidebar: { width: state.sidebarWidth, view: state.sidebarView },
    fileTab: { diffStyle: state.diffStyle },
  };
}

/**
 * What of `json` still applies; anything malformed is dropped. A bare plane
 * id, saved before planes were keyed by host, is on `local`, cc's own
 * machine.
 */
export function fromSaved(
  json: string | null,
  sessions: Record<number, SessionInfo>,
  local: HostKey | null = null,
): Partial<
  Pick<
    State,
    | "selectedPlaneId"
    | "activeTab"
    | "collapsed"
    | "hostCollapsed"
    | "sidebarView"
    | "fontSize"
    | "toolPanelOpen"
    | "activeTool"
    | "toolPanelWidth"
    | "sidebarWidth"
    | "diffStyle"
  >
> {
  const saved = parse(json);
  if (!saved) return {};
  const keyed = (id: string) => (local && hostOfPlane(id) === null ? planeKey(local, id) : id);
  const idByKey = new Map(Object.values(sessions).map((s) => [s.key, s.id]));
  const result: ReturnType<typeof fromSaved> = {};
  if (typeof saved.selectedPlaneId === "string") {
    result.selectedPlaneId = keyed(saved.selectedPlaneId);
  }
  if (typeof saved.fontSize === "number" && Number.isFinite(saved.fontSize)) {
    result.fontSize = saved.fontSize;
  }
  const activeTab: Record<string, number> = {};
  for (const [savedId, value] of entries(saved.activeTab)) {
    const planeId = keyed(savedId);
    const id =
      typeof value === "string"
        ? idByKey.get(value)
        : value && typeof value === "object"
          ? sessionsOf({ sessions }, planeId).at(-1)?.id
          : undefined;
    if (id !== undefined && sessions[id]?.planeId === planeId) activeTab[planeId] = id;
  }
  result.activeTab = activeTab;
  result.collapsed = Object.fromEntries(
    entries(saved.collapsed)
      .filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean")
      .map(([id, collapsed]) => [keyed(id), collapsed]),
  );
  result.hostCollapsed = Object.fromEntries(
    entries(saved.hostCollapsed).filter(
      (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
    ),
  );
  const toolPanel = object(saved.toolPanel);
  if (typeof toolPanel.open === "boolean") result.toolPanelOpen = toolPanel.open;
  if (TOOLS.some((tool) => tool === toolPanel.tool)) result.activeTool = toolPanel.tool as Tool;
  if (typeof toolPanel.width === "number" && Number.isFinite(toolPanel.width)) {
    result.toolPanelWidth = toolPanel.width;
  }
  const fileTab = object(saved.fileTab);
  if (fileTab.diffStyle === "unified" || fileTab.diffStyle === "split") {
    result.diffStyle = fileTab.diffStyle;
  }
  const sidebar = object(saved.sidebar);
  if (typeof sidebar.width === "number" && Number.isFinite(sidebar.width)) {
    result.sidebarWidth = sidebar.width;
  }
  if (sidebar.view === "planes" || sidebar.view === "recent") result.sidebarView = sidebar.view;
  return result;
}

function parse(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const value: unknown = JSON.parse(json);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function entries(value: unknown): [string, unknown][] {
  return Object.entries(object(value));
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
