import { IconButton } from "@bitplane/ui";
import { Sidebar as Bar, PlaneRow } from "@bitplane/ui/patterns";
import { Menu, MenuItem } from "@tauri-apps/api/menu";
import { Network } from "lucide-react";
import type { MouseEvent } from "react";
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
import { ResizeHandle } from "../ui/ResizeHandle";
import { HostFilter } from "./HostFilter";

/** `titlebarInset`: macOS draws its traffic lights over the header. */
export function Sidebar({ titlebarInset = false }: { titlebarInset?: boolean }) {
  const platform = useStore((s) => s.platform);
  const rows = useStore(useShallow(visiblePlanes));
  const width = useStore((s) => s.sidebarWidth);
  const planesDir = useStore((s) => s.planes.planesDir);
  const refreshedAt = useStore((s) => s.planes.refreshedAt);
  const envWarning = useStore((s) => s.planes.envWarning);
  return (
    <Bar
      style={{ width }}
      titlebarInset={titlebarInset}
      hideTitle={platform === "mac"}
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
      }}
      onExpandAll={() => setAllCollapsed(false)}
      onCollapseAll={() => setAllCollapsed(true)}
      onRefresh={() => void refresh()}
      onCreatePlane={openCreateDialog}
      onSettings={() => openSettings()}
      hostFilter={<HostFilter />}
      planesDir={planesDir ?? undefined}
      refreshedAt={refreshedAt !== null ? new Date(refreshedAt).toLocaleTimeString() : undefined}
      envWarning={envWarning}
      footerActions={
        <IconButton size="icon-xs" label="Gateways" onClick={openGatewaysDialog}>
          <Network />
        </IconButton>
      }
    >
      {rows.map((plane) => (
        <PlaneGroup key={plane.id} plane={plane} />
      ))}
    </Bar>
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
  return (
    <PlaneRow
      id={plane.name}
      kind={plane.kind === "plane" ? "ready" : plane.kind}
      hostColour={colour}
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
