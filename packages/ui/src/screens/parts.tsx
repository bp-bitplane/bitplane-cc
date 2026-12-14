import { ChevronsDownUp, ChevronsUpDown, RefreshCw } from "lucide-react";
import { IconButton } from "#components/button";
import type { ToolId } from "./shell";

/** A tool panel's header actions, as cc's ToolActions shows them for a ready plane. */
export function ToolActions({ tool }: { tool: ToolId }) {
  return (
    <>
      {tool === "source-control" && (
        <IconButton label="Expand all">
          <ChevronsUpDown />
        </IconButton>
      )}
      <IconButton label="Collapse all">
        <ChevronsDownUp />
      </IconButton>
      <IconButton label="Refresh (⌘R)">
        <RefreshCw />
      </IconButton>
    </>
  );
}
