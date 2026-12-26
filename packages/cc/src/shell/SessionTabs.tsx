import {
  AdjutantIcon,
  AgentOverlay,
  ExitedBar,
  HostCrumb,
  SessionSlot,
  Tab,
  TabBar,
  TabRenameInput,
} from "@bitplane/ui/patterns";
import { File } from "lucide-react";
import { useRef, useState } from "react";
import { type FileReader, FileTabView } from "../file-tab/FileTabView";
import { labelFor, type Platform } from "../keymap";
import {
  type FileRef,
  type FileTab,
  fileTabKey,
  fileTabTitle,
  folderSuffixes,
  type PlaneFileTabs,
} from "../state/fileTabs";
import type { DiffStyle, SelectedPlane } from "../state/UiState";
import type { PlaneView, TabView } from "./daemonView";
import type { SidebarHost } from "./sidebarView";
import type { PaneView } from "./tabsView";

export interface FileTabActions {
  onSelectFileTab?: (key: string) => void;
  onCloseFileTab?: (key: string) => void;
  onPinFileTab?: (key: string) => void;
  onOpenFile?: (file: FileRef) => void;
  onDiffStyleChange?: (style: DiffStyle) => void;
  onFilePreviewChange?: (key: string, preview: boolean) => void;
}

// What the active file tab reads with, and how it shows.
export interface FileTabPaneView {
  readonly reader: FileReader | undefined;
  readonly version: number;
  readonly diffStyle: DiffStyle;
  readonly preview: boolean | undefined;
}

export interface SessionActions {
  onSelectSession?: (plane: SelectedPlane, session: string) => void;
  onNewSession?: () => void;
  onCloseSession?: (hostId: string, session: string) => void;
  /** `name` null clears the user's name. */
  onRenameSession?: (hostId: string, session: string, name: string | null) => void;
  onRestartSession?: (hostId: string, session: string) => void;
}

/**
 * The selected plane's tabs and the new-session button, then its host. Holding the go-to-tab
 * modifier shows each tab's number in place of its icon.
 */
export function PlaneTabBar({
  host,
  plane,
  active,
  fileTabs = NO_FILE_TABS,
  numbered,
  gatewayUrl,
  platform,
  actions,
}: {
  host: SidebarHost;
  plane: PlaneView;
  // The active session tab; undefined while a file tab is active.
  active: string | undefined;
  // The plane's file tabs, after its sessions.
  fileTabs?: PlaneFileTabs;
  numbered: boolean;
  gatewayUrl: string;
  platform: Platform;
  actions: SessionActions & FileTabActions;
}) {
  const canOpen = plane.kind !== "gone" && plane.kind !== "creating" && !host.stale;
  const suffixes = folderSuffixes(fileTabs.tabs);
  return (
    <TabBar
      aria-label={`Tabs in ${plane.id}`}
      onNewSession={actions.onNewSession}
      newSessionTitle={`New session (${labelFor(platform, "newTab")})`}
      newSessionDisabled={!canOpen}
      trailing={
        <HostCrumb
          plane={plane.id}
          host={`${host.id} · via ${gatewayUrl}`}
          icon={host.icon}
          colour={host.colour}
        />
      }
    >
      {plane.tabs.map((tab, index) => (
        <SessionTab
          key={tab.id}
          tab={tab}
          position={index + 1}
          active={tab.id === active}
          numbered={numbered}
          onSelect={() => actions.onSelectSession?.({ hostId: host.id, planeId: plane.id }, tab.id)}
          onRename={(name) => actions.onRenameSession?.(host.id, tab.id, name)}
          onClose={() => actions.onCloseSession?.(host.id, tab.id)}
        />
      ))}
      {fileTabs.tabs.map((tab) => {
        const key = fileTabKey(tab);
        const suffix = suffixes.get(key);
        const folder = tab.path.includes("/") ? tab.path.slice(0, tab.path.lastIndexOf("/")) : "";
        return (
          <Tab
            key={key}
            label={fileTabTitle(tab)}
            ariaLabel={suffix ? `${fileTabTitle(tab)} ${suffix}` : undefined}
            suffix={suffix}
            slot={<File className="size-3.25 shrink-0" aria-hidden />}
            active={key === fileTabs.active}
            preview={!tab.pinned}
            title={folder ? `${plane.id}/${folder}` : plane.id}
            onSelect={() => actions.onSelectFileTab?.(key)}
            onDoubleClick={() => actions.onPinFileTab?.(key)}
            onClose={() => actions.onCloseFileTab?.(key)}
          />
        );
      })}
    </TabBar>
  );
}

/** The active file tab's file, where the terminal would be. */
export function FileTabPane({
  tab,
  plane,
  view,
  actions,
}: {
  tab: FileTab;
  plane: PlaneView;
  view: FileTabPaneView | undefined;
  actions: FileTabActions;
}) {
  const key = fileTabKey(tab);
  return (
    <section aria-label={fileTabTitle(tab)} className="relative flex min-h-0 flex-1 flex-col">
      <FileTabView
        tab={tab}
        plane={{ name: plane.id, kind: plane.kind === "draft" ? "creating" : plane.kind }}
        reader={view?.reader}
        version={view?.version ?? 0}
        diffStyle={view?.diffStyle ?? "unified"}
        onDiffStyleChange={(style) => actions.onDiffStyleChange?.(style)}
        preview={view?.preview}
        onPreviewChange={(preview) => actions.onFilePreviewChange?.(key, preview)}
        onOpenFile={(path) => actions.onOpenFile?.({ path, mode: "file" })}
      />
    </section>
  );
}

/**
 * What goes with the active tab's terminal: the bar under a shell that ended, or the card over
 * an agent that did. The terminal itself is in the TerminalStack above it.
 */
export function SessionPane({
  hostId,
  tab,
  pane,
  actions,
}: {
  hostId: string;
  tab: TabView;
  pane: PaneView | undefined;
  actions: SessionActions;
}) {
  const end = pane?.end;
  const restart = () => actions.onRestartSession?.(hostId, tab.id);
  const close = () => actions.onCloseSession?.(hostId, tab.id);
  return (
    <section aria-label={tab.label} className="flex shrink-0 flex-col">
      {end?.kind === "shell" && (
        <ExitedBar
          message={end.message}
          failed={end.failed}
          gone={end.gone}
          onRestart={restart}
          onClose={close}
        />
      )}
      {end?.kind === "agent" && (
        <AgentOverlay
          title={end.title}
          detail={end.detail}
          error={end.error}
          actionLabel={end.action}
          gone={end.gone}
          autoFocus
          onAction={restart}
          onOk={close}
        />
      )}
    </section>
  );
}

/** A session's tab; double-clicking its label renames it in place. */
function SessionTab({
  tab,
  position,
  active,
  numbered,
  onSelect,
  onRename,
  onClose,
}: {
  tab: TabView;
  position: number;
  active: boolean;
  numbered: boolean;
  onSelect: () => void;
  onRename: (name: string | null) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  // An input removed while focused may still blur; only the first finish counts.
  const finished = useRef(false);
  const label = `${position} · ${tab.label}`;
  const finish = (value: string | null) => {
    if (finished.current) return;
    finished.current = true;
    setEditing(false);
    if (value === null) return;
    const name = value.trim() || null;
    if (name !== tab.name) onRename(name);
  };

  return (
    <Tab
      label={tab.label}
      ariaLabel={label}
      suffix={tab.suffix}
      title={tab.suffix ? `${label} — ${tab.suffix}` : label}
      active={active}
      slot={
        <SessionSlot
          kind={tab.kind}
          icon={tabIcon(tab)}
          agentState={tab.agentState}
          agentLabel={tab.agentLabel}
          number={numbered ? position : undefined}
        />
      }
      editor={
        editing && (
          <TabRenameInput
            aria-label={`Rename ${label}`}
            defaultValue={tab.name ?? ""}
            placeholder={tab.program}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") finish(e.currentTarget.value);
              else if (e.key === "Escape") finish(null);
            }}
            onBlur={(e) => finish(e.currentTarget.value)}
          />
        )
      }
      onSelect={onSelect}
      onDoubleClick={() => {
        // An Adjutant tab is called after its first message.
        if (tab.adjutant) return;
        finished.current = false;
        setEditing(true);
      }}
      onClose={onClose}
    />
  );
}

/** What stands for the tab in place of its agent's icon, if anything. */
export const tabIcon = (tab: TabView) =>
  tab.adjutant && tab.kind ? <AdjutantIcon kind={tab.kind} /> : undefined;

const NO_FILE_TABS: PlaneFileTabs = { tabs: [], active: null };
