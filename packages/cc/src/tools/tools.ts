import type { Tool } from "../state/UiState";

export const TOOLS = ["sourceControl", "files"] as const satisfies readonly Tool[];

export const TOOL_LABELS: Record<Tool, string> = {
  sourceControl: "Source control",
  files: "Files",
};

// Picking the open tool closes the panel; picking another opens the panel on it.
export function pickTool(
  panel: { readonly open: boolean; readonly tool: Tool },
  tool: Tool,
): { open: boolean; tool: Tool } {
  return panel.open && panel.tool === tool ? { open: false, tool } : { open: true, tool };
}
