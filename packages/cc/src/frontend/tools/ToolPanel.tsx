import { IconButton } from "@bitplane/ui";
import { EmptyState, PanelHeader } from "@bitplane/ui/patterns";
import { ChevronsDownUp, ChevronsUpDown, RefreshCw } from "lucide-react";
import type { FileRef } from "../../backend/files/fileContents";
import type { PlaneToolsData } from "../../backend/state/PlaneTools";
import { labelFor, type Platform } from "../keymap";
import { MAX_TOOL_PANEL_WIDTH, MIN_TOOL_PANEL_WIDTH, type Tool } from "../state/UiState";
import { Files } from "./files/Files";
import { ResizeHandle } from "./ResizeHandle";
import { SourceControl } from "./SourceControl";
import type { ToolPanelView } from "./toolPanelView";
import { TOOL_LABELS } from "./tools";

export interface ToolPanelActions {
  onResize?: (width: number) => void;
  onOpenFile?: (tab: FileRef) => void;
  onFilesExpanded?: (expanded: readonly string[]) => void;
  onRefresh?: (tool: Tool) => void;
  onCollapsedChange?: (collapsed: ReadonlySet<string>) => void;
}

export function ToolPanel({
  tool,
  width,
  view,
  data,
  activeFileTab,
  collapsed = NONE_COLLAPSED,
  platform,
  actions = {},
}: {
  tool: Tool;
  width: number;
  view: ToolPanelView;
  // The host's tool data; it shows `view.target` once `data.target` is that plane.
  data: PlaneToolsData | undefined;
  activeFileTab: FileRef | undefined;
  // Repo paths whose Source control sections are collapsed.
  collapsed?: ReadonlySet<string>;
  platform: Platform;
  actions?: ToolPanelActions;
}) {
  const setCollapsed = (next: ReadonlySet<string>) => actions.onCollapsedChange?.(next);
  const target = view.screen === null ? view.target : null;
  const shown = target && data?.target?.planeId === target.planeId ? data : undefined;
  const repos = shown?.sourceControl.kind === "ready" ? shown.sourceControl.repos : null;
  const toggle = (path: string) => {
    const next = new Set(collapsed);
    if (!next.delete(path)) next.add(path);
    setCollapsed(next);
  };
  const refresh = (
    <IconButton
      label={`Refresh (${labelFor(platform, "refresh")})`}
      onClick={() => actions.onRefresh?.(tool)}
    >
      <RefreshCw size={14} strokeWidth={1.75} />
    </IconButton>
  );

  return (
    <aside
      className="relative flex min-h-0 shrink-0 flex-col border-l bg-panel"
      style={{ width }}
      aria-label={TOOL_LABELS[tool]}
    >
      <ResizeHandle
        edge="left"
        label="Resize tool panel"
        width={width}
        min={MIN_TOOL_PANEL_WIDTH}
        max={MAX_TOOL_PANEL_WIDTH}
        onResize={(next) => actions.onResize?.(next)}
      />
      <PanelHeader
        title={TOOL_LABELS[tool]}
        actions={
          target &&
          (tool === "sourceControl" ? (
            <>
              <IconButton label="Expand all" onClick={() => setCollapsed(new Set())}>
                <ChevronsUpDown size={14} strokeWidth={1.75} />
              </IconButton>
              <IconButton
                label="Collapse all"
                onClick={() => setCollapsed(new Set((repos ?? []).map((r) => r.path)))}
              >
                <ChevronsDownUp size={14} strokeWidth={1.75} />
              </IconButton>
              {refresh}
            </>
          ) : (
            <>
              <IconButton label="Collapse all" onClick={() => actions.onFilesExpanded?.([])}>
                <ChevronsDownUp size={14} strokeWidth={1.75} />
              </IconButton>
              {refresh}
            </>
          ))
        }
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        {!target ? (
          <Notice view={view} />
        ) : tool === "sourceControl" ? (
          <SourceControl
            data={shown?.sourceControl ?? { kind: "loading" }}
            root={target.root}
            activeFileTab={activeFileTab}
            collapsed={collapsed}
            onToggle={toggle}
            onOpen={(tab) => actions.onOpenFile?.(tab)}
          />
        ) : shown ? (
          <Files
            key={target.planeId}
            data={shown.files}
            repos={repos}
            root={target.root}
            onExpandedChange={(expanded) => actions.onFilesExpanded?.(expanded)}
            onOpen={(path) => actions.onOpenFile?.({ path, mode: "file" })}
          />
        ) : (
          <EmptyState tone="loading" title="Listing files…" />
        )}
      </div>
    </aside>
  );
}

function Notice({ view }: { view: ToolPanelView }) {
  switch (view.screen) {
    case "gone":
      return (
        <EmptyState title={`${view.planeId} is gone`}>Its plane root no longer exists.</EmptyState>
      );
    case "creating":
      return (
        <EmptyState title={`${view.planeId} is being created`}>
          Tools are available once it's ready.
        </EmptyState>
      );
    default:
      return <EmptyState title="No plane">Select a plane in the sidebar.</EmptyState>;
  }
}

const NONE_COLLAPSED: ReadonlySet<string> = new Set();
