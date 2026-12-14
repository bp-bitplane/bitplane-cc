import { Menu, MenuItem } from "@tauri-apps/api/menu";
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Network,
  Plus,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { labelFor } from "../keymap";
import { hostColour, hostId, hostLongLabel } from "../store/hosts";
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
  openGatewaysDialog,
  refresh,
  requestCloseSession,
  type ShownPlane,
  selectPlane,
  selectSession,
  setAllCollapsed,
  setSidebarWidth,
  toggleCollapsed,
  useStore,
  visiblePlanes,
} from "../store/store";
import { SessionSlot, useNumbersShown } from "../tabs/SessionSlot";
import { PlaneBadges } from "../ui/Badges";
import { ResizeHandle } from "../ui/ResizeHandle";
import { HostFilter } from "./HostFilter";
import styles from "./Sidebar.module.css";

export function Sidebar() {
  const platform = useStore((s) => s.platform);
  const rows = useStore(useShallow(visiblePlanes));
  const width = useStore((s) => s.sidebarWidth);
  return (
    <aside className={styles.sidebar} style={{ width }}>
      <ResizeHandle
        edge="right"
        label="Resize sidebar"
        width={width}
        min={MIN_SIDEBAR_WIDTH}
        max={MAX_SIDEBAR_WIDTH}
        onResize={setSidebarWidth}
      />
      <header className={styles.head} data-tauri-drag-region>
        {platform !== "mac" && <span>Planes</span>}
        <span className={styles.headActions}>
          <IconButton title="Expand all" onClick={() => setAllCollapsed(false)}>
            <ChevronsUpDown size={14} strokeWidth={1.75} />
          </IconButton>
          <IconButton title="Collapse all" onClick={() => setAllCollapsed(true)}>
            <ChevronsDownUp size={14} strokeWidth={1.75} />
          </IconButton>
          <IconButton
            title={`Refresh (${labelFor(platform, "refresh")})`}
            onClick={() => void refresh()}
          >
            <RefreshCw size={14} strokeWidth={1.75} />
          </IconButton>
          <IconButton
            title={`Create plane (${labelFor(platform, "createPlane")})`}
            onClick={openCreateDialog}
          >
            <Plus size={14} strokeWidth={1.75} />
          </IconButton>
        </span>
      </header>
      <HostFilter />
      <nav className={styles.list} aria-label="Planes">
        {rows.map((plane) => (
          <PlaneGroup key={plane.id} plane={plane} />
        ))}
      </nav>
      <Footer />
    </aside>
  );
}

function PlaneGroup({ plane }: { plane: ShownPlane }) {
  const selected = useStore((s) => s.selectedPlaneId === plane.id);
  const sessions = useStore(useShallow((s) => sessionsOf(s, plane.id)));
  const expanded = useStore((s) => isExpanded(s, plane.id));
  const current = useStore((s) => activeSession(s, plane.id));
  const platform = useStore((s) => s.platform);
  const numbered = useNumbersShown(platform) && selected;
  const colour = useStore((s) => hostColour(s.gateways, hostId(plane.host)));
  const hostName = useStore((s) => hostLongLabel(s.gateways, plane.host));
  const rowClass = [
    styles.plane,
    selected && styles.selected,
    plane.kind === "gone" && styles.gone,
    plane.kind === "draft" && styles.draft,
    plane.stale && styles.stale,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={`${styles.group} ${selected ? styles.groupSelected : ""}`}>
      <div className={rowClass}>
        <button
          type="button"
          className={`${styles.chevron} ${expanded ? styles.open : ""}`}
          style={{ visibility: sessions.length > 0 ? "visible" : "hidden" }}
          aria-label={expanded ? `Collapse ${plane.name}` : `Expand ${plane.name}`}
          aria-expanded={expanded}
          tabIndex={-1}
          onClick={() => toggleCollapsed(plane.id, expanded)}
        >
          <ChevronRight size={14} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className={styles.planeButton}
          aria-current={selected || undefined}
          tabIndex={-1}
          title={hostName}
          onClick={() => selectPlane(plane.id)}
          onContextMenu={(e) => void showPlaneMenu(e, plane)}
        >
          <span className={styles.hostMark} style={{ background: colour }} />
          <span className={styles.planeId}>{plane.name}</span>
          {plane.stale && <span className={styles.staleBadge}>stale</span>}
          <PlaneBadges plane={plane} sessionCount={expanded ? 0 : sessions.length} />
        </button>
      </div>
      {expanded && (
        <div className={styles.sessions}>
          {sessions.map((session, index) => (
            <div
              key={session.id}
              className={`${styles.session} ${selected && session.id === current?.id ? styles.current : ""}`}
            >
              <SessionSlot session={session} position={index + 1} numbered={numbered} />
              <button
                type="button"
                className={styles.sessionButton}
                aria-label={tabLabel(session, index + 1)}
                title={tabTooltip(session, index + 1)}
                tabIndex={-1}
                onClick={() => selectSession(plane.id, session.id)}
              >
                {sessionTitle(session)}
                {programTitle(session) && (
                  <span className={styles.suffix}>{programTitle(session)}</span>
                )}
              </button>
              <button
                type="button"
                className={styles.close}
                aria-label={`Close ${tabLabel(session, index + 1)}`}
                tabIndex={-1}
                onClick={() => void requestCloseSession(session.id)}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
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

function Footer() {
  const platform = useStore((s) => s.platform);
  const planesDir = useStore((s) => s.planes.planesDir);
  const refreshedAt = useStore((s) => s.planes.refreshedAt);
  const envWarning = useStore((s) => s.planes.envWarning);
  return (
    <footer className={styles.footer}>
      {envWarning && <div className={styles.envWarning}>{envWarning}</div>}
      <div className={styles.footerRow}>
        <div title="Resolved planes directory">
          {planesDir ?? "…"}
          {refreshedAt !== null && <> · refreshed {new Date(refreshedAt).toLocaleTimeString()}</>}
        </div>
        <IconButton title="Gateways" onClick={openGatewaysDialog}>
          <Network size={13} />
        </IconButton>
        <IconButton
          title={`Settings (${labelFor(platform, "settings")})`}
          onClick={() => openSettings()}
        >
          <Settings size={13} />
        </IconButton>
      </div>
    </footer>
  );
}

function IconButton({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={styles.iconButton}
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
