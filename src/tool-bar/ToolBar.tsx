import { ToolBar as Bar } from "@bitplane/ui/patterns";
import { Files, GitBranch, type LucideIcon, SquareCode } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { labelFor } from "../keymap";
import { NOT_ON_THIS_MACHINE, onThisMachine } from "../store/selectors";
import { openInVscode, selectTool, useStore } from "../store/store";
import { toolPanelView } from "./toolPanelView";
import { TOOL_LABELS, TOOLS, type Tool } from "./tools";

const TOOL_ICONS: Record<Tool, LucideIcon> = {
  sourceControl: GitBranch,
  files: Files,
};

const VSCODE = "vscode";

export function ToolBar() {
  const { planeId, screen } = useStore(useShallow(toolPanelView));
  const local = useStore((s) => planeId === null || onThisMachine(s, planeId));
  const platform = useStore((s) => s.platform);
  const active = useStore((s) => (s.toolPanelOpen ? s.activeTool : undefined));
  return (
    <Bar
      tools={TOOLS.map((tool) => {
        const Icon = TOOL_ICONS[tool];
        return {
          id: tool,
          label: TOOL_LABELS[tool],
          icon: <Icon strokeWidth={1.75} />,
          shortcut: labelFor(platform, tool),
        };
      })}
      pinned={[
        {
          id: VSCODE,
          label: "Open in VS Code",
          icon: <SquareCode strokeWidth={1.75} />,
          title: local ? undefined : NOT_ON_THIS_MACHINE,
          disabled: planeId === null || screen !== null || !local,
        },
      ]}
      active={active}
      onSelect={(id) => {
        if (id === VSCODE) {
          if (planeId) void openInVscode(planeId);
        } else selectTool(id as Tool);
      }}
    />
  );
}
