import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuEntries,
  ContextMenuTrigger,
} from "@bitplane/ui";
import {
  HostAlert,
  HostChip,
  HostFilter,
  HostSection,
  PlaneRow,
  RecentGroupLabel,
  RecentRow,
  SessionSlot,
  Sidebar,
  type SidebarView,
} from "@bitplane/ui/patterns";
import { useState } from "react";
import type { SelectedPlane, UiStateData } from "../state/UiState";
import type { DaemonView, PlaneView } from "./daemonView";
import { type HostsView, hostFailure, type RecentGroupView, type SidebarHost } from "./sidebarView";
import { activeTabOf } from "./tabsView";

export interface SidebarActions {
  onViewChange?: (view: SidebarView) => void;
  onHostFilter?: (hostId: string | null) => void;
  onSelect?: (plane: SelectedPlane) => void;
  onSelectSession?: (plane: SelectedPlane, session: string) => void;
  onRestartHost?: (hostId: string) => void;
  onRefresh?: (hostId: string) => void;
  onDuplicate?: (plane: SelectedPlane) => void;
  onSettings?: () => void;
}

/**
 * The Sidebar: the planes of the hosts the filter shows, under a section per host while it shows
 * more than one, or their sessions by last reply under Recent.
 */
export function HostsSidebar({
  view,
  hosts,
  daemons,
  recent,
  gatewayUrl,
  gatewayName,
  selected,
  activeTab,
  numbered = false,
  envWarning,
  titlebarInset,
  actions,
}: {
  view: SidebarView;
  hosts: HostsView;
  daemons: ReadonlyMap<string, DaemonView>;
  recent: readonly RecentGroupView[];
  gatewayUrl: string;
  gatewayName: string;
  selected: SelectedPlane | null;
  activeTab: UiStateData["activeTab"];
  /** Numbers the selected plane's tabs while the go-to-tab modifier is held. */
  numbered?: boolean;
  /** Why some hosts' sessions don't get their login-shell environment. */
  envWarning?: string;
  titlebarInset?: boolean;
  actions: SidebarActions;
}) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const grouped = hosts.shown.length > 1;
  const failure = hostFailure(hosts, view === "planes" && grouped);
  const title = (hostId: string) => `${hostId} · via ${gatewayName}`;
  const planesOf = (hostId: string) => daemons.get(hostId)?.planes ?? [];
  const isSelected = (hostId: string, planeId: string) =>
    selected?.hostId === hostId && selected.planeId === planeId;
  // The session whose tab is on screen in the plane: its last active one, else its first.
  const currentOf = (hostId: string, plane: PlaneView) =>
    isSelected(hostId, plane.id)
      ? activeTabOf(plane, activeTab[hostId]?.[plane.id])?.id
      : undefined;
  const restart = (hostId: string) => () => actions.onRestartHost?.(hostId);

  const planeRows = (host: SidebarHost) =>
    planesOf(host.id).map((p) => {
      const key = `${host.id}/${p.id}`;
      const plane = { hostId: host.id, planeId: p.id };
      return (
        <ContextMenu key={key}>
          <ContextMenuTrigger>
            <PlaneRow
              id={p.id}
              kind={p.kind}
              stale={host.stale}
              findings={[...p.findings]}
              hostTitle={title(host.id)}
              tabs={[...p.tabs]}
              selected={isSelected(host.id, p.id)}
              currentTabId={currentOf(host.id, p)}
              numbered={numbered && isSelected(host.id, p.id)}
              expanded={expanded.has(key)}
              onToggle={() => setExpanded(toggled(key))}
              onSelect={() => actions.onSelect?.(plane)}
              onSelectTab={(tab) => actions.onSelectSession?.(plane, tab.id)}
            />
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuEntries
              entries={[{ label: "Duplicate plane…", run: () => actions.onDuplicate?.(plane) }]}
            />
          </ContextMenuContent>
        </ContextMenu>
      );
    });

  return (
    <Sidebar
      view={view}
      onViewChange={actions.onViewChange}
      onSettings={actions.onSettings}
      titlebarInset={titlebarInset}
      envWarning={envWarning}
      onExpandAll={() => {
        setCollapsed(new Set());
        setExpanded(
          new Set(hosts.shown.flatMap((h) => planesOf(h.id).map((p) => `${h.id}/${p.id}`))),
        );
      }}
      onCollapseAll={() => {
        setCollapsed(new Set(hosts.shown.map((host) => host.id)));
        setExpanded(new Set());
      }}
      onRefresh={() => {
        for (const host of hosts.shown) actions.onRefresh?.(host.id);
      }}
      hostFilter={
        <HostFilter
          gateways={[
            {
              name: gatewayName,
              url: gatewayUrl,
              status: hosts.gateway.status,
              hosts: hosts.hosts.map((host) => ({
                id: host.id,
                label: host.id,
                title: title(host.id),
                colour: host.colour,
                icon: host.icon,
                state: host.state,
                planes: planesOf(host.id).length,
                error: host.error,
              })),
            },
          ]}
          selected={hosts.filter}
          onSelect={actions.onHostFilter}
          alert={
            failure && (
              <HostAlert
                host={failure.label}
                error={failure.error}
                onRetry={failure.restart !== undefined ? restart(failure.restart) : undefined}
              />
            )
          }
        />
      }
    >
      {view === "recent"
        ? recent.flatMap(({ id, label, sessions }) => [
            <RecentGroupLabel key={id}>{label}</RecentGroupLabel>,
            ...sessions.map(({ hostId, planeId, tab, time }) => {
              const host = hosts.hosts.find((h) => h.id === hostId);
              const plane = planesOf(hostId).find((p) => p.id === planeId);
              return (
                <RecentRow
                  key={`${hostId}/${tab.id}`}
                  slot={<SessionSlot kind={tab.kind} agentState={tab.agentState} />}
                  label={tab.label}
                  plane={planeId}
                  chip={
                    grouped &&
                    host && <HostChip icon={host.icon} colour={host.colour} title={title(hostId)} />
                  }
                  time={time}
                  timeTitle={
                    tab.lastActiveAt > 0 ? new Date(tab.lastActiveAt).toLocaleString() : undefined
                  }
                  current={plane !== undefined && currentOf(hostId, plane) === tab.id}
                  onSelect={() => actions.onSelectSession?.({ hostId, planeId }, tab.id)}
                />
              );
            }),
          ])
        : grouped
          ? hosts.shown.map((host) => (
              <HostSection
                key={host.id}
                label={host.id}
                title={title(host.id)}
                icon={host.icon}
                colour={host.colour}
                state={host.state}
                error={host.error}
                planes={planesOf(host.id).length}
                collapsed={collapsed.has(host.id)}
                onToggle={() => setCollapsed(toggled(host.id))}
                onRetry={host.retry ? restart(host.id) : undefined}
              >
                {planeRows(host)}
              </HostSection>
            ))
          : hosts.shown.flatMap(planeRows)}
    </Sidebar>
  );
}

// Adds `id` to a set state, or takes it out.
const toggled = (id: string) => (current: ReadonlySet<string>) => {
  const next = new Set(current);
  if (!next.delete(id)) next.add(id);
  return next;
};
