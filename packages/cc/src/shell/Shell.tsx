import { MainArea, ReconnectingOverlay } from "@bitplane/ui/patterns";
import { detectPlatform, type Platform } from "../keymap";
import type { SelectedPlane, UiStateData } from "../state/UiState";
import { type BannerActions, Banners } from "./Banners";
import type { BannerView } from "./bannersView";
import type { DaemonView } from "./daemonView";
import { HostsSidebar, type SidebarActions } from "./HostsSidebar";
import { type MainActions, MainScreen } from "./MainScreen";
import type { MainView } from "./mainView";
import { type HostsView, type RecentGroupView, sessionOverlay } from "./sidebarView";

/**
 * The cc window: the Sidebar with the planes of `hosts` the filter shows, from their daemons in
 * `daemons`, or their sessions under Recent; and the main area with its banners and `main`'s
 * screen.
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
  actions?: MainActions & BannerActions & Omit<SidebarActions, "onRefresh">;
}) {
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
          actions={actions}
        />
        {overlay && <ReconnectingOverlay>{overlay}</ReconnectingOverlay>}
      </MainArea>
    </div>
  );
}

const NO_HOSTS: HostsView = {
  gateway: { status: "connecting" },
  hosts: [],
  filter: null,
  shown: [],
};
