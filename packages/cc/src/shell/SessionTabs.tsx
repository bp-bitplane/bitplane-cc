import {
  AgentOverlay,
  EmptyState,
  ExitedBar,
  HostCrumb,
  SessionSlot,
  Tab,
  TabBar,
  TabRenameInput,
} from "@bitplane/ui/patterns";
import { useRef, useState } from "react";
import { labelFor, type Platform } from "../keymap";
import type { SelectedPlane } from "../state/UiState";
import type { PlaneView, TabView } from "./daemonView";
import type { SidebarHost } from "./sidebarView";
import type { PaneView } from "./tabsView";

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
  numbered,
  gatewayUrl,
  platform,
  actions,
}: {
  host: SidebarHost;
  plane: PlaneView;
  active: string | undefined;
  numbered: boolean;
  gatewayUrl: string;
  platform: Platform;
  actions: SessionActions;
}) {
  const canOpen = plane.kind !== "gone" && plane.kind !== "creating" && !host.stale;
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
    </TabBar>
  );
}

/**
 * The active tab's session: a placeholder where its terminal goes, with the bar under a shell
 * that ended or the card over an agent that did.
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
    <section aria-label={tab.label} className="relative flex min-h-0 flex-1 flex-col">
      <EmptyState title={tab.label}>
        <p>The terminal isn't available in the browser yet.</p>
        {pane && <code>{pane.root}</code>}
      </EmptyState>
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
        finished.current = false;
        setEditing(true);
      }}
      onClose={onClose}
    />
  );
}
