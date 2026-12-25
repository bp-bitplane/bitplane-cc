import { CommandPalette, KindIcon, MainArea, ReconnectingOverlay } from "@bitplane/ui/patterns";
import { useState } from "react";
import { detectPlatform, type Platform } from "../keymap";
import type { SelectedPlane, UiStateData } from "../state/UiState";
import { type BannerActions, Banners } from "./Banners";
import type { BannerView } from "./bannersView";
import type { DaemonView, PlaneView } from "./daemonView";
import { HostsSidebar, type SidebarActions } from "./HostsSidebar";
import { type LauncherItem, launcherItems } from "./launcherView";
import { type MainActions, MainScreen } from "./MainScreen";
import type { MainView } from "./mainView";
import { type HostsView, type RecentGroupView, sessionOverlay } from "./sidebarView";

/**
 * The cc window: the Sidebar with the planes of `hosts` the filter shows, from their daemons in
 * `daemons`, or their sessions under Recent; and the main area with its banners and `main`'s
 * screen, from which the Launcher starts a session in the selected plane through `onStart`.
 */
export function Shell({
  hosts = NO_HOSTS,
  daemons = new Map(),
  recent = [],
  sidebarView = "planes",
  gatewayUrl,
  main,
  banners = [],
  selected = null,
  activeTab = {},
  platform = detectPlatform(),
  onStart,
  actions = {},
}: {
  hosts?: HostsView;
  daemons?: ReadonlyMap<string, DaemonView>;
  recent?: readonly RecentGroupView[];
  sidebarView?: UiStateData["sidebarView"];
  gatewayUrl: string;
  main: MainView;
  banners?: readonly BannerView[];
  selected?: SelectedPlane | null;
  activeTab?: UiStateData["activeTab"];
  platform?: Platform;
  onStart?: (hostId: string, plane: PlaneView, item: LauncherItem) => void;
  actions?: Omit<MainActions, "onNewSession"> & BannerActions & Omit<SidebarActions, "onRefresh">;
}) {
  const [launching, setLaunching] = useState(false);

  const daemon = selected && daemons.get(selected.hostId);
  const plane = daemon?.planes.find((p) => p.id === selected?.planeId);
  const overlay =
    main.screen === "tabs"
      ? sessionOverlay(hosts.hosts.find((h) => h.id === main.hostId))
      : undefined;

  return (
    <div className="flex h-full bg-background text-foreground">
      <HostsSidebar
        view={sidebarView}
        hosts={hosts}
        daemons={daemons}
        recent={recent}
        gatewayUrl={gatewayUrl}
        selected={selected}
        activeTab={activeTab}
        actions={{ ...actions, onRefresh: actions.onRetry }}
      />
      <MainArea
        banners={
          banners.length > 0 && (
            <Banners banners={banners} gatewayUrl={gatewayUrl} actions={actions} />
          )
        }
      >
        <MainScreen
          view={main}
          gatewayUrl={gatewayUrl}
          root={plane?.root}
          platform={platform}
          actions={{ ...actions, onNewSession: () => setLaunching(true) }}
        />
        {overlay && <ReconnectingOverlay>{overlay}</ReconnectingOverlay>}
      </MainArea>
      {selected && daemon && plane && (
        <Launcher
          open={launching}
          planeId={plane.id}
          items={launcherItems(daemon, plane)}
          onClose={() => setLaunching(false)}
          onPick={(item) => {
            setLaunching(false);
            onStart?.(selected.hostId, plane, item);
          }}
        />
      )}
    </div>
  );
}

/** What can be started in a plane: type to filter, ↑/↓ to move, Enter to start. */
function Launcher({
  open,
  planeId,
  items,
  onClose,
  onPick,
}: {
  open: boolean;
  planeId: string;
  items: readonly LauncherItem[];
  onClose: () => void;
  onPick: (item: LauncherItem) => void;
}) {
  const label = `Start in ${planeId}`;
  return (
    <CommandPalette
      open={open}
      onOpenChange={(next) => !next && onClose()}
      label={label}
      placeholder={`${label}…`}
      emptyText="Nothing matches"
      groups={[
        {
          id: "start",
          items: items.map((item) => ({
            id: item.id,
            label: item.label,
            icon: <KindIcon kind={item.kind} />,
            disabled: item.disabled,
            reason: item.reason,
          })),
        },
      ]}
      onPick={({ id }) => {
        const item = items.find((i) => i.id === id);
        if (item) onPick(item);
      }}
    />
  );
}

const NO_HOSTS: HostsView = {
  gateway: { status: "connecting" },
  hosts: [],
  filter: null,
  shown: [],
};
