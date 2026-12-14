import { EmptyState, PanelHeader } from "@bitplane/ui/patterns";
import { useShallow } from "zustand/react/shallow";
import { planeName } from "../store/hosts";
import {
  MAX_TOOL_PANEL_WIDTH,
  MIN_TOOL_PANEL_WIDTH,
  setToolPanelWidth,
  useStore,
} from "../store/store";
import { ResizeHandle } from "../ui/ResizeHandle";
import { Files, FilesActions } from "./files/Files";
import { SourceControl, SourceControlActions } from "./SourceControl";
import { type ToolPanelView, toolPanelView } from "./toolPanelView";
import { TOOL_LABELS, type Tool } from "./tools";

export function ToolPanel() {
  const open = useStore((s) => s.toolPanelOpen);
  const tool = useStore((s) => s.activeTool);
  const width = useStore((s) => s.toolPanelWidth);
  const view = useStore(useShallow(toolPanelView));
  if (!open) return null;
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
        onResize={setToolPanelWidth}
      />
      <PanelHeader
        title={TOOL_LABELS[tool]}
        actions={
          view.screen === null && view.planeId && <ToolActions tool={tool} planeId={view.planeId} />
        }
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        {view.screen === null && view.planeId ? (
          <ToolContent tool={tool} planeId={view.planeId} />
        ) : (
          <Notice view={view} />
        )}
      </div>
    </aside>
  );
}

function ToolContent({ tool, planeId }: { tool: Tool; planeId: string }) {
  switch (tool) {
    case "sourceControl":
      return <SourceControl planeId={planeId} />;
    case "files":
      return <Files planeId={planeId} />;
  }
}

function ToolActions({ tool, planeId }: { tool: Tool; planeId: string }) {
  switch (tool) {
    case "sourceControl":
      return <SourceControlActions planeId={planeId} />;
    case "files":
      return <FilesActions planeId={planeId} />;
  }
}

function Notice({ view }: { view: ToolPanelView }) {
  switch (view.screen) {
    case "empty":
      return <EmptyState title="No plane">Select a plane in the sidebar.</EmptyState>;
    case "gone":
      return (
        <EmptyState title={`${planeName(view.planeId ?? "")} is gone`}>
          Its plane root no longer exists.
        </EmptyState>
      );
    case "creating":
      return (
        <EmptyState title={`${planeName(view.planeId ?? "")} is being created`}>
          Tools are available once it's ready.
        </EmptyState>
      );
    default:
      return null;
  }
}
