import {
  Sidebar as Bar,
  HostChip,
  HostSection,
  PlaneRow,
  RECENT_GROUPS,
  type RecentGroup,
  RecentGroupLabel,
  RecentRow,
  recentGroup,
} from "@bitplane/ui/patterns";
import { Menu, MenuItem } from "@tauri-apps/api/menu";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { HostView, SessionInfo } from "../ipc";
import { labelFor } from "../keymap";
import {
  allHosts,
  hostColour,
  hostIcon,
  hostId,
  hostLabel,
  hostLongLabel,
  hostState,
  planeHostId,
  planeName,
} from "../store/hosts";
import {
  activeSession,
  isExpanded,
  programTitle,
  sessionsOf,
  sessionTitle,
  tabLabel,
  tabTooltip,
} from "../store/selectors";
import { openSettings } from "../store/settings";
import {
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  openCreateDialog,
  openDuplicateDialog,
  recentSessions,
  refresh,
  requestCloseSession,
  type ShownPlane,
  type State,
  selectPlane,
  selectSession,
  setAllCollapsed,
  setSidebarView,
  setSidebarWidth,
  toggleCollapsed,
  toggleHostCollapsed,
  useStore,
  visiblePlanes,
} from "../store/store";
import { SessionSlot, useNumbersShown } from "../tabs/SessionSlot";
import { ResizeHandle } from "../ui/ResizeHandle";
import { HostFilter, hostFailures } from "./HostFilter";

/** `titlebarInset`: macOS draws its traffic lights over the header. */
export function Sidebar({ titlebarInset = false }: { titlebarInset?: boolean }) {
  const platform = useStore((s) => s.platform);
  const view = useStore((s) => s.sidebarView);
  const width = useStore((s) => s.sidebarWidth);
  const planesDir = useStore((s) => s.planes.planesDir);
  const refreshedAt = useStore((s) => s.planes.refreshedAt);
  const envWarning = useStore((s) => s.planes.envWarning);
  const hosts = useStore(useShallow(shownHosts));
  const grouped = hosts.length > 1;
  const refreshed =
    refreshedAt !== null ? ` · refreshed ${new Date(refreshedAt).toLocaleTimeString()}` : "";
  return (
    <Bar
      style={{ width }}
      view={view}
      titlebarInset={titlebarInset}
      resizeHandle={
        <ResizeHandle
          edge="right"
          label="Resize sidebar"
          width={width}
          min={MIN_SIDEBAR_WIDTH}
          max={MAX_SIDEBAR_WIDTH}
          onResize={setSidebarWidth}
        />
      }
      shortcuts={{
        refresh: labelFor(platform, "refresh"),
        createPlane: labelFor(platform, "createPlane"),
        settings: labelFor(platform, "settings"),
        view: labelFor(platform, "sidebarView"),
      }}
      refreshTitle={planesDir !== null ? `${planesDir}${refreshed}` : undefined}
      onViewChange={setSidebarView}
      onExpandAll={() => setAllCollapsed(false)}
      onCollapseAll={() => setAllCollapsed(true)}
      onRefresh={() => void refresh()}
      onCreatePlane={openCreateDialog}
      onSettings={() => openSettings()}
      hostFilter={<HostFilter headers={view === "planes" && grouped} />}
      envWarning={envWarning}
    >
      {view === "recent" ? (
        <RecentList chips={grouped} />
      ) : grouped ? (
        hosts.map((host) => <HostGroup key={hostId(host.key)} host={host} />)
      ) : (
        <PlaneRows />
      )}
    </Bar>
  );
}

/** The hosts the filter shows, in list order. */
function shownHosts(state: Pick<State, "gateways" | "hostFilter">): HostView[] {
  return allHosts(state.gateways)
    .map(({ host }) => host)
    .filter((host) => state.hostFilter === null || hostId(host.key) === state.hostFilter);
}

function HostGroup({ host }: { host: HostView }) {
  const id = hostId(host.key);
  const planes = useStore(
    useShallow((s) => visiblePlanes(s).filter((plane) => hostId(plane.host) === id)),
  );
  const collapsed = useStore((s) => s.hostCollapsed[id] === true);
  const state = useStore((s) => hostState(s, id));
  const gateways = useStore((s) => s.gateways);
  const daemons = useStore((s) => s.daemons);
  const failure = hostFailures({ gateways, daemons, hostFilter: null }).find((f) => f.host === id);
  const label = useStore((s) => hostLabel(s.gateways, host.key));
  const title = useStore((s) => hostLongLabel(s.gateways, host.key));
  const colour = useStore((s) => hostColour(s.gateways, id));
  const icon = useStore((s) => hostIcon(s.gateways, host.key));
  return (
    <HostSection
      label={label}
      title={title}
      icon={icon}
      colour={colour}
      state={state}
      error={failure?.error}
      planes={planes.length}
      collapsed={collapsed}
      onToggle={() => toggleHostCollapsed(id)}
      onRetry={failure?.retry}
    >
      {planes.map((plane) => (
        <PlaneGroup key={plane.id} plane={plane} />
      ))}
    </HostSection>
  );
}

function PlaneRows() {
  const rows = useStore(useShallow(visiblePlanes));
  return rows.map((plane) => <PlaneGroup key={plane.id} plane={plane} />);
}

function PlaneGroup({ plane }: { plane: ShownPlane }) {
  const selected = useStore((s) => s.selectedPlaneId === plane.id);
  const sessions = useStore(useShallow((s) => sessionsOf(s, plane.id)));
  const expanded = useStore((s) => isExpanded(s, plane.id));
  const current = useStore((s) => activeSession(s, plane.id));
  const platform = useStore((s) => s.platform);
  const numbered = useNumbersShown(platform) && selected;
  const hostName = useStore((s) => hostLongLabel(s.gateways, plane.host));
  return (
    <PlaneRow
      id={plane.name}
      kind={plane.kind === "plane" ? "ready" : plane.kind}
      hostTitle={hostName}
      stale={plane.stale}
      findings={plane.findings}
      selected={selected}
      expanded={expanded}
      currentTabId={current ? String(current.id) : undefined}
      tabs={sessions.map((session, index) => ({
        id: String(session.id),
        label: sessionTitle(session),
        ariaLabel: tabLabel(session, index + 1),
        title: tabTooltip(session, index + 1),
        suffix: programTitle(session) ?? undefined,
        kind: session.agent,
        slot: <SessionSlot session={session} position={index + 1} numbered={numbered} />,
      }))}
      onToggle={() => toggleCollapsed(plane.id, expanded)}
      onSelect={() => selectPlane(plane.id)}
      onSelectTab={(tab) => selectSession(plane.id, Number(tab.id))}
      onCloseTab={(tab) => void requestCloseSession(Number(tab.id))}
      onContextMenu={(e) => void showPlaneMenu(e, plane)}
    />
  );
}

/**
 * Every open session, the latest reply first, under labels for when it replied. While the pointer
 * is over it, each row keeps its place and group; a new session joins the top of its group.
 */
function RecentList({ chips }: { chips: boolean }) {
  const sessions = useStore(useShallow(recentSessions));
  const now = useNow(30_000);
  const [hovered, setHovered] = useState(false);
  const held = useRef<{ order: number[]; groups: Map<number, RecentGroup> }>({
    order: [],
    groups: new Map(),
  });
  if (!hovered) {
    held.current = {
      order: sessions.map((s) => s.id),
      groups: new Map(sessions.map((s) => [s.id, recentGroup(s.lastActiveAt, now)])),
    };
  }
  const { order, groups } = held.current;
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const fresh = sessions.filter((s) => !groups.has(s.id));
  const ordered = [...fresh, ...order.flatMap((id) => byId.get(id) ?? [])];
  const groupOf = (s: SessionInfo) => groups.get(s.id) ?? recentGroup(s.lastActiveAt, now);
  return (
    <div
      className="flex flex-col"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {RECENT_GROUPS.flatMap(({ id, label }) => {
        const rows = ordered.filter((s) => groupOf(s) === id);
        if (rows.length === 0) return [];
        return [
          <RecentGroupLabel key={id}>{label}</RecentGroupLabel>,
          ...rows.map((session) => (
            <RecentSession key={session.id} session={session} now={now} chip={chips} />
          )),
        ];
      })}
    </div>
  );
}

function RecentSession({
  session,
  now,
  chip,
}: {
  session: SessionInfo;
  now: number;
  chip: boolean;
}) {
  const current = useStore(
    (s) =>
      s.selectedPlaneId === session.planeId && activeSession(s, session.planeId)?.id === session.id,
  );
  const host = planeHostId(session.planeId);
  const hostChip = useStore(
    useShallow((s) => {
      const found = allHosts(s.gateways).find(({ host: h }) => hostId(h.key) === host);
      return found
        ? {
            icon: hostIcon(s.gateways, found.host.key),
            colour: hostColour(s.gateways, hostId(found.host.key)),
            title: hostLongLabel(s.gateways, found.host.key),
          }
        : null;
    }),
  );
  const at = session.lastActiveAt;
  return (
    <RecentRow
      slot={<SessionSlot session={session} position={0} numbered={false} />}
      label={sessionTitle(session)}
      title={programTitle(session) ?? undefined}
      plane={planeName(session.planeId)}
      chip={chip && hostChip && <HostChip {...hostChip} />}
      time={at > 0 ? relativeTime(at, now) : ""}
      timeTitle={at > 0 ? new Date(at).toLocaleString() : undefined}
      current={current}
      onSelect={() => selectSession(session.planeId, session.id)}
      onClose={() => void requestCloseSession(session.id)}
    />
  );
}

/** `now`, `3m`, `2h`, `4d`. */
export function relativeTime(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86_400)}d`;
}

function useNow(every: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

let planeMenu: Promise<Menu> | null = null;
let planeMenuTarget: ShownPlane | null = null;

async function showPlaneMenu(e: MouseEvent, plane: ShownPlane): Promise<void> {
  if (plane.kind !== "plane") return;
  e.preventDefault();
  planeMenuTarget = plane;
  planeMenu ??= createPlaneMenu();
  await (await planeMenu).popup();
}

// One long-lived menu: an item built inline in `Menu.new` loses its action when Tauri drops it,
// and a per-click menu closed after `popup()` races the click event.
async function createPlaneMenu(): Promise<Menu> {
  const duplicate = await MenuItem.new({
    text: "Duplicate plane…",
    action: () => planeMenuTarget && openDuplicateDialog(planeMenuTarget),
  });
  return Menu.new({ items: [duplicate] });
}
