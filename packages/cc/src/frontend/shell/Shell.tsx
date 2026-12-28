import { cn } from "@bitplane/ui";
import { MainArea, ReconnectingOverlay } from "@bitplane/ui/patterns";
import type { Attachments } from "../../backend/state/Attachments";
import type { PlaneToolsData } from "../../backend/state/PlaneTools";
import { gatewayName } from "../../backend/utils/gatewayUrl";
import { detectPlatform, type Platform } from "../keymap";
import { type FileTab, fileTabKey, type PlaneFileTabs } from "../state/fileTabs";
import type { SelectedPlane, Tool, UiStateData } from "../state/UiState";
import { TerminalStack } from "../terminal/TerminalStack";
import { ToolBar } from "../tools/ToolBar";
import { ToolPanel, type ToolPanelActions } from "../tools/ToolPanel";
import type { ToolPanelView } from "../tools/toolPanelView";
import { useNumbersShown } from "../useNumbersShown";
import { type BannerActions, Banners } from "./Banners";
import type { BannerView } from "./bannersView";
import type { DaemonView } from "./daemonView";
import { HostsSidebar, type SidebarActions } from "./HostsSidebar";
import { type MainActions, MainScreen } from "./MainScreen";
import type { MainView } from "./mainView";
import {
  type FileTabActions,
  FileTabPane,
  type FileTabPaneView,
  PlaneTabBar,
  type SessionActions,
  SessionPane,
} from "./SessionTabs";
import { type HostsView, type RecentGroupView, sessionOverlay } from "./sidebarView";
import { activeTabOf, type PaneView } from "./tabsView";

export function Shell({
  hosts = NO_HOSTS,
  daemons = new Map(),
  recent = [],
  sidebarView = "planes",
  envWarning,
  gatewayUrl,
  gatewayName: named,
  main,
  banners = [],
  selected = null,
  activeTab = {},
  pane,
  platform = detectPlatform(),
  titlebarInset,
  terminals,
  fileTabs,
  fileTab,
  tools,
  actions = {},
}: {
  hosts?: HostsView;
  daemons?: ReadonlyMap<string, DaemonView>;
  recent?: readonly RecentGroupView[];
  sidebarView?: UiStateData["sidebarView"];
  envWarning?: string;
  gatewayUrl: string;
  // The name cc's settings give the gateway; its URL's host without one.
  gatewayName?: string;
  main: MainView;
  banners?: readonly BannerView[];
  selected?: SelectedPlane | null;
  activeTab?: UiStateData["activeTab"];
  pane?: PaneView;
  platform?: Platform;
  // The window's own controls cover the sidebar's top left corner.
  titlebarInset?: boolean;
  // Sessions' terminals: each host's attachments, and its sessions once they're known.
  terminals?: {
    readonly live: ReadonlyMap<string, ReadonlySet<string>>;
    readonly attachments: ReadonlyMap<string, Attachments | undefined>;
  };
  // The selected plane's file tabs.
  fileTabs?: PlaneFileTabs;
  // How the active file tab reads and shows its file.
  fileTab?: FileTabPaneView;
  // The tool bar and panel; the panel shows while `open`.
  tools?: {
    readonly open: boolean;
    readonly tool: Tool;
    readonly width: number;
    readonly view: ToolPanelView;
    readonly data: PlaneToolsData | undefined;
    readonly activeFileTab: FileTab | undefined;
    readonly collapsed?: ReadonlySet<string>;
  };
  actions?: MainActions &
    BannerActions &
    Omit<SidebarActions, "onRefresh"> &
    SessionActions &
    FileTabActions &
    ToolPanelActions & { onPickTool?: (tool: Tool) => void };
}) {
  const numbered = useNumbersShown(platform);
  const daemon = selected && daemons.get(selected.hostId);
  const plane = daemon?.planes.find((p) => p.id === selected?.planeId);
  const host = main.screen === "tabs" ? hosts.hosts.find((h) => h.id === main.hostId) : undefined;
  const overlay = host && sessionOverlay(host);
  const tab = selected && plane && activeTabOf(plane, activeTab[selected.hostId]?.[plane.id]);
  const file = fileTabs?.tabs.find((t) => fileTabKey(t) === fileTabs.active);
  const shown =
    main.screen === "tabs" && tab && !file ? { hostId: main.hostId, session: tab.id } : null;

  return (
    <div className="flex h-full bg-background text-foreground">
      <HostsSidebar
        view={sidebarView}
        hosts={hosts}
        daemons={daemons}
        recent={recent}
        gatewayUrl={gatewayUrl}
        gatewayName={named ?? gatewayName(gatewayUrl, [])}
        selected={selected}
        activeTab={activeTab}
        numbered={numbered}
        envWarning={envWarning}
        titlebarInset={titlebarInset}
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
              active={file ? undefined : tab?.id}
              fileTabs={fileTabs}
              numbered={numbered}
              gatewayName={named ?? gatewayName(gatewayUrl, [])}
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
              onOpenUrl={actions.onOpenUrl}
            />
          </div>
        )}
        {main.screen !== "tabs" ? (
          <MainScreen view={main} gatewayUrl={gatewayUrl} platform={platform} actions={actions} />
        ) : file && plane ? (
          // Keyed so a tab's read and "Show anyway" don't carry over to the next one.
          <FileTabPane
            key={`${main.hostId}\0${plane.id}\0${fileTabKey(file)}`}
            tab={file}
            plane={plane}
            view={fileTab}
            actions={actions}
          />
        ) : (
          tab && <SessionPane hostId={main.hostId} tab={tab} pane={pane} actions={actions} />
        )}
        {overlay && <ReconnectingOverlay>{overlay}</ReconnectingOverlay>}
      </MainArea>
      {tools?.open && (
        <ToolPanel
          tool={tools.tool}
          width={tools.width}
          view={tools.view}
          data={tools.data}
          activeFileTab={tools.activeFileTab}
          collapsed={tools.collapsed}
          platform={platform}
          actions={actions}
        />
      )}
      {tools && (
        <ToolBar
          active={tools.open ? tools.tool : undefined}
          platform={platform}
          onSelect={(tool) => actions.onPickTool?.(tool)}
        />
      )}
    </div>
  );
}

const NO_HOSTS: HostsView = {
  gateway: { status: "connecting" },
  hosts: [],
  filter: null,
  shown: [],
};
