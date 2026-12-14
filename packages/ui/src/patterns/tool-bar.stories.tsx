import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronsDownUp, Files, GitBranch, RefreshCw, SquareCode } from "lucide-react";
import { IconButton } from "#components/button";
import { EmptyState } from "./empty-state";
import { PanelHeader } from "./panel-header";
import { ToolBar } from "./tool-bar";

const meta: Meta = { title: "Patterns/Tool bar and panel", parameters: { layout: "fullscreen" } };
export default meta;

const tools = [
  { id: "sourceControl", label: "Source control", icon: <GitBranch />, shortcut: "⌘⇧G" },
  { id: "files", label: "Files", icon: <Files />, shortcut: "⌘⇧E" },
];
const vscode = { id: "vscode", label: "Open in VS Code", icon: <SquareCode /> };

export const WithPanel: StoryObj = {
  name: "Tool panel open",
  render: () => (
    <div className="flex h-screen justify-end">
      <section className="flex w-75 flex-col border-l bg-panel">
        <PanelHeader
          title="Source control"
          actions={
            <>
              <IconButton label="Collapse all">
                <ChevronsDownUp />
              </IconButton>
              <IconButton label="Refresh">
                <RefreshCw />
              </IconButton>
            </>
          }
        />
        <EmptyState tone="loading" title="Reading git status…" />
      </section>
      <ToolBar tools={tools} pinned={[vscode]} active="sourceControl" />
    </div>
  ),
};

export const Closed: StoryObj = {
  name: "Tool panel closed, no plane",
  render: () => (
    <div className="flex h-screen justify-end">
      <ToolBar tools={tools} pinned={[{ ...vscode, disabled: true }]} />
    </div>
  ),
};
