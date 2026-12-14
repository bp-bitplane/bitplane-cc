import type { CSSProperties, ReactNode } from "react";
import { type MenuEntry, MenuPanel } from "../../src";
import { FILE_MENU, FOLDER_MENU, PLANE_MENU, REMOTE_FILE_MENU } from "../../src/menu/fixtures";
import { EmptyState, SourceControlSection } from "../../src/patterns";
import { BITPLANE_CC_REPO, PLANES } from "../../src/patterns/fixtures";
import { ToolActions } from "../parts";
import { AppShell, type ToolId } from "../shell";
import { FakeTerminal } from "../stand-ins/FakeTerminal";
import { FakeTree } from "../stand-ins/FakeTree";
import type { Screen } from "./screen";

const GROUP = "Tool panel";
const MENUS = "Context menus";

export const screens: Screen[] = [
  {
    id: "tool-panel/source-control",
    group: GROUP,
    title: "Source control",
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
  },
  {
    id: "tool-panel/source-control-loading",
    group: GROUP,
    title: "Reading git status",
    render: () => (
      <ToolShell tool="source-control">
        <EmptyState tone="loading" title="Reading git status…" />
      </ToolShell>
    ),
  },
  {
    id: "tool-panel/source-control-error",
    group: GROUP,
    title: "Couldn't read git status",
    render: () => (
      <ToolShell tool="source-control">
        <EmptyState tone="error" title="Couldn't read git status">
          <p>bp status exited with code 128: not a git repository</p>
        </EmptyState>
      </ToolShell>
    ),
  },
  {
    id: "tool-panel/no-repositories",
    group: GROUP,
    title: "No repositories",
    render: () => (
      <ToolShell tool="source-control">
        <EmptyState title="No repositories">
          <p>This plane has no Members and no git repos at its root or in projects/.</p>
        </EmptyState>
      </ToolShell>
    ),
  },
  {
    id: "tool-panel/files",
    group: GROUP,
    title: "Files",
    render: () => (
      <ToolShell tool="files">
        <FakeTree />
      </ToolShell>
    ),
  },
  {
    id: "tool-panel/files-loading",
    group: GROUP,
    title: "Listing files",
    render: () => (
      <ToolShell tool="files">
        <EmptyState tone="loading" title="Listing files…" />
      </ToolShell>
    ),
  },
  {
    id: "tool-panel/files-error",
    group: GROUP,
    title: "Couldn't list files",
    render: () => (
      <ToolShell tool="files">
        <EmptyState tone="error" title="Couldn't list files">
          <p>Permission denied (os error 13)</p>
        </EmptyState>
      </ToolShell>
    ),
  },
  {
    id: "tool-panel/no-plane",
    group: GROUP,
    title: "No plane",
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
  },
  {
    id: "tool-panel/gone",
    group: GROUP,
    title: "Plane is gone",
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
  },
  {
    id: "tool-panel/creating",
    group: GROUP,
    title: "Being created",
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
  },
  {
    id: "tool-panel/closed",
    group: GROUP,
    title: "Panel closed",
    render: () => (
      <AppShell>
        <FakeTerminal />
      </AppShell>
    ),
  },
  {
    id: "menus/plane",
    group: MENUS,
    title: "Plane menu",
    render: () => (
      <AppShell
        overlay={<Menu entries={PLANE_MENU} label="Plane" style={{ left: 150, top: 226 }} />}
      >
        <FakeTerminal />
      </AppShell>
    ),
  },
  {
    id: "menus/file",
    group: MENUS,
    title: "File menu",
    render: () => (
      <ToolShell
        tool="files"
        overlay={<Menu entries={FILE_MENU} label="File" style={{ right: 150, top: 262 }} />}
      >
        <FakeTree />
      </ToolShell>
    ),
  },
  {
    id: "menus/file-remote",
    group: MENUS,
    title: "File menu, plane on another machine",
    render: () => (
      <ToolShell
        tool="files"
        plane="train-embeddings"
        overlay={<Menu entries={REMOTE_FILE_MENU} label="File" style={{ right: 150, top: 262 }} />}
      >
        <FakeTree />
      </ToolShell>
    ),
  },
  {
    id: "menus/folder",
    group: MENUS,
    title: "Folder menu",
    render: () => (
      <ToolShell
        tool="files"
        overlay={<Menu entries={FOLDER_MENU} label="Folder" style={{ right: 170, top: 214 }} />}
      >
        <FakeTree />
      </ToolShell>
    ),
  },
];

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
