import { cn } from "@bitplane/ui";
import { MainArea, ReconnectingOverlay } from "@bitplane/ui/patterns";
import { detectPlatform, type Platform } from "../keymap";
import type { Attachments } from "../state/Attachments";
import type { SelectedPlane, UiStateData } from "../state/UiState";
import { TerminalStack } from "../terminal/TerminalStack";
import { useNumbersShown } from "../useNumbersShown";
import { type BannerActions, Banners } from "./Banners";
import type { BannerView } from "./bannersView";
import type { DaemonView } from "./daemonView";
import { HostsSidebar, type SidebarActions } from "./HostsSidebar";
import { type MainActions, MainScreen } from "./MainScreen";
import type { MainView } from "./mainView";
import { PlaneTabBar, type SessionActions, SessionPane } from "./SessionTabs";
import { type HostsView, type RecentGroupView, sessionOverlay } from "./sidebarView";
import { activeTabOf, type PaneView } from "./tabsView";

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
  pane,
  platform = detectPlatform(),
  terminals,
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
  pane?: PaneView;
  platform?: Platform;
  // Sessions' terminals: each host's attachments, and its sessions once they're known.
  terminals?: {
    readonly live: ReadonlyMap<string, ReadonlySet<string>>;
    readonly attachments: ReadonlyMap<string, Attachments | undefined>;
  };
  actions?: MainActions & BannerActions & Omit<SidebarActions, "onRefresh"> & SessionActions;
}) {
  const numbered = useNumbersShown(platform);
  const daemon = selected && daemons.get(selected.hostId);
  const plane = daemon?.planes.find((p) => p.id === selected?.planeId);
  const host = main.screen === "tabs" ? hosts.hosts.find((h) => h.id === main.hostId) : undefined;
  const overlay = host && sessionOverlay(host);
  const tab = selected && plane && activeTabOf(plane, activeTab[selected.hostId]?.[plane.id]);
  const shown = main.screen === "tabs" && tab ? { hostId: main.hostId, session: tab.id } : null;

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
        numbered={numbered}
        actions={{ ...actions, onRefresh: actions.onRetry }}
      />
      <MainArea
        tabBar={
          main.screen === "tabs" &&
          host &&
          plane && (
            <PlaneTabBar
              host={host}
              plane={plane}
              active={tab?.id}
              numbered={numbered}
              gatewayUrl={gatewayUrl}
              platform={platform}
              actions={actions}
            />
          )
        }
        banners={
          banners.length > 0 && (
            <Banners banners={banners} gatewayUrl={gatewayUrl} actions={actions} />
          )
        }
      >
        {terminals && (
          // Always mounted, so terminals keep their screens while another view shows.
          <div
            className={cn("min-h-0", shown ? "relative flex-1" : "invisible absolute inset-0")}
            aria-hidden={!shown}
          >
            <TerminalStack
              shown={shown}
              live={terminals.live}
              attachments={terminals.attachments}
              platform={platform}
            />
          </div>
        )}
        {main.screen !== "tabs" ? (
          <MainScreen view={main} gatewayUrl={gatewayUrl} platform={platform} actions={actions} />
        ) : (
          tab && <SessionPane hostId={main.hostId} tab={tab} pane={pane} actions={actions} />
        )}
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
