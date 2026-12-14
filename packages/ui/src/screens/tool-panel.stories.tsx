import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CSSProperties, ReactNode } from "react";
import { type MenuEntry, MenuPanel } from "../index";
import { FILE_MENU, FOLDER_MENU, PLANE_MENU, REMOTE_FILE_MENU } from "../menu/fixtures";
import { EmptyState, SourceControlSection } from "../patterns";
import { BITPLANE_CC_REPO, PLANES } from "../patterns/fixtures";
import { ToolActions } from "./parts";
import { AppShell, type ToolId, WindowFrame } from "./shell";
import { FakeTerminal } from "./stand-ins/FakeTerminal";
import { FakeTree } from "./stand-ins/FakeTree";

const meta: Meta = {
  title: "Screens/Tool panel",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const SourceControl: StoryObj = {
  name: "Source control",
  render: () => (
    <ToolShell tool="source-control">
      <SourceControlSection {...BITPLANE_CC_REPO} behind={1} />
      <SourceControlSection
        name="bitplane-sessiond"
        branch="alfonz/m2"
        warning="Detached HEAD"
        groups={[{ title: "Changes", changes: [{ path: "src/daemon.rs", kind: "modified" }] }]}
      />
      <SourceControlSection
        name="bitplane-protocol"
        branch="main"
        defaultExpanded={false}
        groups={[{ title: "Untracked", changes: [{ path: "notes.md", kind: "untracked" }] }]}
      />
    </ToolShell>
  ),
};

export const SourceControlLoading: StoryObj = {
  name: "Reading git status",
  render: () => (
    <ToolShell tool="source-control">
      <EmptyState tone="loading" title="Reading git status…" />
    </ToolShell>
  ),
};

export const SourceControlError: StoryObj = {
  name: "Couldn't read git status",
  render: () => (
    <ToolShell tool="source-control">
      <EmptyState tone="error" title="Couldn't read git status">
        <p>bp status exited with code 128: not a git repository</p>
      </EmptyState>
    </ToolShell>
  ),
};

export const NoRepositories: StoryObj = {
  name: "No repositories",
  render: () => (
    <ToolShell tool="source-control">
      <EmptyState title="No repositories">
        <p>This plane has no Members and no git repos at its root or in projects/.</p>
      </EmptyState>
    </ToolShell>
  ),
};

export const Files: StoryObj = {
  name: "Files",
  render: () => (
    <ToolShell tool="files">
      <FakeTree />
    </ToolShell>
  ),
};

export const FilesLoading: StoryObj = {
  name: "Listing files",
  render: () => (
    <ToolShell tool="files">
      <EmptyState tone="loading" title="Listing files…" />
    </ToolShell>
  ),
};

export const FilesError: StoryObj = {
  name: "Couldn't list files",
  render: () => (
    <ToolShell tool="files">
      <EmptyState tone="error" title="Couldn't list files">
        <p>Permission denied (os error 13)</p>
      </EmptyState>
    </ToolShell>
  ),
};

export const NoPlane: StoryObj = {
  name: "No plane",
  render: () => (
    <AppShell
      plane={null}
      tool="source-control"
      toolPanel={
        <EmptyState title="No plane">
          <p>Select a plane in the sidebar.</p>
        </EmptyState>
      }
    >
      <EmptyState title="Select a plane">
        <p>Pick a plane in the sidebar, or press ⌘P to switch to one.</p>
      </EmptyState>
    </AppShell>
  ),
};

export const Gone: StoryObj = {
  name: "Plane is gone",
  render: () => (
    <AppShell
      plane="old-spike"
      tool="source-control"
      toolPanel={
        <EmptyState title="old-spike is gone">
          <p>Its plane root no longer exists.</p>
        </EmptyState>
      }
    >
      <FakeTerminal />
    </AppShell>
  ),
};

export const Creating: StoryObj = {
  name: "Being created",
  render: () => (
    <AppShell
      plane="new-plane"
      tool="files"
      toolPanel={
        <EmptyState title="new-plane is being created">
          <p>Tools are available once it's ready.</p>
        </EmptyState>
      }
    >
      <EmptyState tone="loading" title="Creating new-plane…" />
    </AppShell>
  ),
};

export const Closed: StoryObj = {
  name: "Panel closed",
  render: () => (
    <AppShell>
      <FakeTerminal />
    </AppShell>
  ),
};

export const PlaneMenu: StoryObj = {
  name: "Plane menu",
  render: () => (
    <AppShell overlay={<Menu entries={PLANE_MENU} label="Plane" style={{ left: 150, top: 226 }} />}>
      <FakeTerminal />
    </AppShell>
  ),
};

export const FileMenu: StoryObj = {
  name: "File menu",
  render: () => (
    <ToolShell
      tool="files"
      overlay={<Menu entries={FILE_MENU} label="File" style={{ right: 150, top: 262 }} />}
    >
      <FakeTree />
    </ToolShell>
  ),
};

export const FileRemoteMenu: StoryObj = {
  name: "File menu, plane on another machine",
  render: () => (
    <ToolShell
      tool="files"
      plane="train-embeddings"
      overlay={<Menu entries={REMOTE_FILE_MENU} label="File" style={{ right: 150, top: 262 }} />}
    >
      <FakeTree />
    </ToolShell>
  ),
};

export const FolderMenu: StoryObj = {
  name: "Folder menu",
  render: () => (
    <ToolShell
      tool="files"
      overlay={<Menu entries={FOLDER_MENU} label="Folder" style={{ right: 170, top: 214 }} />}
    >
      <FakeTree />
    </ToolShell>
  ),
};

function ToolShell({
  tool,
  plane = PLANES[0]?.id,
  overlay,
  children,
}: {
  tool: ToolId;
  plane?: string;
  overlay?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AppShell
      plane={plane}
      tool={tool}
      toolActions={<ToolActions tool={tool} />}
      toolPanel={<div className="h-full overflow-hidden">{children}</div>}
      overlay={overlay}
    >
      <FakeTerminal />
    </AppShell>
  );
}

/** A context menu as it shows after a right-click, placed within the window frame. */
function Menu({
  entries,
  label,
  style,
}: {
  entries: MenuEntry[];
  label: string;
  style: CSSProperties;
}) {
  return <MenuPanel aria-label={label} entries={entries} className="absolute z-50" style={style} />;
}
