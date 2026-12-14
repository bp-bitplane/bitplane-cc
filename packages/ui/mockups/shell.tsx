import { Code, FolderTree, GitBranch } from "lucide-react";
import type { ReactNode } from "react";
import {
  type FilterGateway,
  HostCrumb,
  HostFilter,
  MainArea,
  PanelHeader,
  PlaneRow,
  type PlaneTab,
  SessionSlot,
  Sidebar,
  Tab,
  TabBar,
  ToolBar,
} from "../src/patterns";
import { GATEWAYS, PLANES } from "../src/patterns/fixtures";

export type Plane = (typeof PLANES)[number];
export type ToolId = "source-control" | "files";

export interface FileTab {
  id: string;
  label: string;
  preview?: boolean;
}

/**
 * The cc window as screens compose it: Sidebar (with the HostFilter) | MainArea | tool panel | ToolBar.
 * Every slot has a default so a screen only states what differs.
 */
export function AppShell({
  planes = PLANES,
  gateways = GATEWAYS,
  hostFilter = null,
  hostFilterOpen = false,
  hostErrors,
  plane = planes[0]?.id ?? null,
  activeTab,
  fileTabs = [],
  numbered = false,
  tabBar,
  banners,
  tool = null,
  toolTitle,
  toolActions,
  toolPanel,
  envWarning,
  vscodeDisabled,
  overlay,
  children,
}: {
  planes?: Plane[];
  gateways?: FilterGateway[];
  /** The host the sidebar is filtered to. */
  hostFilter?: string | null;
  hostFilterOpen?: boolean;
  hostErrors?: ReactNode;
  plane?: string | null;
  activeTab?: string;
  fileTabs?: FileTab[];
  numbered?: boolean;
  /** Replaces the tab bar built from the plane's tabs; `null` hides it. */
  tabBar?: ReactNode | null;
  banners?: ReactNode;
  tool?: ToolId | null;
  toolTitle?: string;
  toolActions?: ReactNode;
  toolPanel?: ReactNode;
  envWarning?: string;
  /** cc disables it whenever the main area shows a screen instead of tabs. */
  vscodeDisabled?: boolean;
  overlay?: ReactNode;
  children?: ReactNode;
}) {
  const hosts = gateways.flatMap((g) => g.hosts);
  const hostOf = (p: Plane) => hosts.find((h) => h.id === p.host);
  const shown = hostFilter === null ? planes : planes.filter((p) => p.host === hostFilter);
  const selected = planes.find((p) => p.id === plane);
  const selectedHost = selected && hostOf(selected);
  const local = selected === undefined || selected.host === LOCAL_HOST;
  const current = activeTab ?? selected?.tabs[0]?.id;
  const tabs =
    tabBar === undefined && selected && (selected.tabs.length > 0 || fileTabs.length > 0) ? (
      <PlaneTabBar
        tabs={selected.tabs}
        fileTabs={fileTabs}
        current={current}
        numbered={numbered}
        crumb={
          selectedHost && (
            <HostCrumb
              plane={selected.id}
              host={selectedHost.title ?? selectedHost.label}
              colour={selectedHost.colour}
            />
          )
        }
      />
    ) : (
      (tabBar ?? undefined)
    );

  return (
    <>
      <Sidebar
        titlebarInset
        planesDir="~/planes"
        refreshedAt="14:02:11"
        envWarning={envWarning}
        shortcuts={{ refresh: "⌘R", createPlane: "⌘N", settings: "⌘," }}
        hostFilter={
          <HostFilter
            gateways={gateways}
            selected={hostFilter}
            open={hostFilterOpen}
            errors={hostErrors}
          />
        }
      >
        {shown.map((p) => (
          <PlaneRow
            key={p.id}
            id={p.id}
            kind={p.kind}
            hostColour={hostOf(p)?.colour}
            hostTitle={hostOf(p)?.title}
            stale={p.stale}
            findings={p.findings}
            tabs={p.tabs}
            selected={p.id === plane}
            expanded={p.id === plane}
            currentTabId={p.id === plane ? current : undefined}
            numbered={numbered && p.id === plane}
          />
        ))}
      </Sidebar>
      <MainArea tabBar={tabs} banners={banners} className="min-w-0 flex-1">
        {children}
      </MainArea>
      {tool && (
        <aside
          aria-label={toolTitle ?? TOOL_TITLES[tool]}
          className="flex w-75 shrink-0 flex-col border-l bg-panel"
        >
          <PanelHeader title={toolTitle ?? TOOL_TITLES[tool]} actions={toolActions} />
          <div className="min-h-0 flex-1 overflow-hidden">{toolPanel}</div>
        </aside>
      )}
      <ToolBar
        tools={[
          { id: "source-control", label: "Source control", icon: <GitBranch />, shortcut: "⌃⇧G" },
          { id: "files", label: "Files", icon: <FolderTree />, shortcut: "⌘⇧E" },
        ]}
        pinned={[
          {
            id: "vscode",
            label: "Open in VS Code",
            icon: <Code />,
            title: local ? undefined : NOT_ON_THIS_MACHINE,
            disabled: vscodeDisabled ?? (!tabs || !local),
          },
        ]}
        active={tool ?? undefined}
      />
      {overlay}
    </>
  );
}

function PlaneTabBar({
  tabs,
  fileTabs,
  current,
  numbered,
  crumb,
}: {
  tabs: PlaneTab[];
  fileTabs: FileTab[];
  current?: string;
  numbered: boolean;
  crumb?: ReactNode;
}) {
  return (
    <TabBar onNewSession={noop} newSessionLabel="New session (⌘T)" trailing={crumb}>
      {tabs.map((tab, i) => (
        <Tab
          key={tab.id}
          label={tab.label}
          suffix={tab.suffix}
          active={tab.id === current}
          slot={
            <SessionSlot
              kind={tab.kind}
              agentState={tab.agentState}
              number={numbered ? i + 1 : undefined}
            />
          }
          onClose={noop}
        />
      ))}
      {fileTabs.map((tab) => (
        <Tab
          key={tab.id}
          label={tab.label}
          preview={tab.preview}
          active={tab.id === current}
          onClose={noop}
        />
      ))}
    </TabBar>
  );
}

/** The host on this machine: only its planes open in VS Code. */
export const LOCAL_HOST = "mac";
export const NOT_ON_THIS_MACHINE = "Only planes on this machine open in VS Code";

const TOOL_TITLES: Record<ToolId, string> = {
  "source-control": "Source control",
  files: "Files",
};

function noop() {}
