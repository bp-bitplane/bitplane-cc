import { ToolBar as Bar } from "@bitplane/ui/patterns";
import { Files, GitBranch, type LucideIcon } from "lucide-react";
import { labelFor, type Platform } from "../keymap";
import type { Tool } from "../state/UiState";
import { TOOL_LABELS, TOOLS } from "./tools";

export function ToolBar({
  active,
  platform,
  onSelect,
}: {
  // The open tool; undefined while the panel is closed.
  active: Tool | undefined;
  platform: Platform;
  onSelect: (tool: Tool) => void;
}) {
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
      active={active}
      onSelect={(id) => onSelect(id as Tool)}
    />
  );
}

const TOOL_ICONS: Record<Tool, LucideIcon> = {
  sourceControl: GitBranch,
  files: Files,
};
