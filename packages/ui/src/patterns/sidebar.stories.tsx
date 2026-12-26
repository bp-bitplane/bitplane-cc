import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import {
  ago,
  GATEWAYS,
  HOSTS,
  PLANES,
  RECENT_NOW,
  recentTabs,
  UNREACHABLE_GATEWAY,
} from "./fixtures";
import { type FilterGateway, HostAlert, HostChip, HostFilter } from "./host";
import { HostSection } from "./host-section";
import { PlaneRow } from "./plane-row";
import { RECENT_GROUPS, RecentGroupLabel, RecentRow, recentGroup } from "./recent-row";
import { SessionSlot } from "./session-slot";
import { Sidebar, type SidebarView } from "./sidebar";

const meta: Meta = { title: "Patterns/Sidebar", parameters: { layout: "fullscreen" } };
export default meta;

const SHORTCUTS = { refresh: "⌘⇧R", createPlane: "⌘⇧N", settings: "⌘,", view: "⌘⇧H" };
const ERROR = { phase: "connect", message: "connection refused (os error 111)" };
const FAILING: FilterGateway[] = [
  ...GATEWAYS.map((g) => ({
    ...g,
    hosts: g.hosts.map((h) =>
      h.id === "gpu-1" ? { ...h, state: "error" as const, error: ERROR } : h,
    ),
  })),
  UNREACHABLE_GATEWAY,
];
const FAILING_HOSTS = FAILING.flatMap((g) => g.hosts);

export const PlanesByHost: StoryObj = {
  name: "Planes, grouped by host",
  render: () => <Interactive view="planes" />,
};

export const Recent: StoryObj = {
  name: "Recent sessions",
  render: () => <Interactive view="recent" />,
};

export const OneHost: StoryObj = {
  name: "Filtered to one host",
  render: () => <Interactive view="planes" filter="mac" />,
};

export const FailingHost: StoryObj = {
  name: "Failing host",
  render: () => <Interactive view="planes" gateways={FAILING} />,
};

export const FailingHostOnRecent: StoryObj = {
  name: "Failing host, Recent tab",
  render: () => <Interactive view="recent" gateways={FAILING} />,
};

export const MacTitlebarWithWarning: StoryObj = {
  name: "macOS title bar, env warning",
  render: () => (
    <div className="flex h-screen">
      <Sidebar
        titlebarInset
        shortcuts={SHORTCUTS}
        refreshTitle="~/planes · refreshed 14:02:11"
        envWarning="Login-shell environment failed on mac: timed out after 5s; its sessions use the daemon's own environment."
        hostFilter={<HostFilter gateways={GATEWAYS} />}
      >
        <PlaneRow id="bitplane-cc-refactor" kind="ready" tabs={[]} />
      </Sidebar>
    </div>
  ),
};

export const NumberedTabs: StoryObj = {
  name: "Plane row, ⌘ held",
  render: () => (
    <aside className="w-70 bg-panel py-1.5">
      <PlaneRow
        id={PLANES[0]?.id ?? ""}
        tabs={PLANES[0]?.tabs}
        selected
        expanded
        currentTabId="s1"
        numbered
      />
    </aside>
  ),
};

/** The whole Sidebar on fixtures, with its tabs, filter and host headers working. */
function Interactive({
  view: initialView,
  filter: initialFilter = null,
  gateways = GATEWAYS,
}: {
  view: SidebarView;
  filter?: string | null;
  gateways?: FilterGateway[];
}) {
  const [view, setView] = useState(initialView);
  const [filter, setFilter] = useState(initialFilter);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const hosts = gateways.flatMap((g) => g.hosts).filter((h) => filter === null || h.id === filter);
  const grouped = hosts.length > 1;
  const failing = (filter === null ? FAILING_HOSTS : hosts).find(
    (h) => h.error && gateways === FAILING,
  );
  const planes = PLANES.filter((p) => filter === null || p.host === filter);
  const row = (plane: (typeof PLANES)[number], i: number) => (
    <PlaneRow
      key={plane.id}
      id={plane.id}
      kind={plane.kind}
      hostTitle={HOSTS.find((h) => h.id === plane.host)?.title}
      stale={plane.host === "gpu-1" && gateways === FAILING}
      findings={plane.findings}
      tabs={plane.tabs}
      selected={i === 0}
      expanded={i === 0}
      currentTabId="s2"
      onCloseTab={() => {}}
    />
  );
  return (
    <div className="flex h-screen">
      <Sidebar
        titlebarInset
        view={view}
        onViewChange={setView}
        shortcuts={SHORTCUTS}
        refreshTitle="~/planes · refreshed 14:02:11"
        hostFilter={
          <HostFilter
            gateways={gateways}
            selected={filter}
            onSelect={setFilter}
            alert={
              failing?.error &&
              (view === "recent" || !grouped) && (
                <HostAlert host={failing.label} error={failing.error} onRetry={() => {}} />
              )
            }
          />
        }
      >
        {view === "recent"
          ? RECENT_GROUPS.flatMap(({ id, label }) => {
              const rows = recentTabs(planes).filter(
                ({ at }) => recentGroup(at, RECENT_NOW) === id,
              );
              if (rows.length === 0) return [];
              return [
                <RecentGroupLabel key={id}>{label}</RecentGroupLabel>,
                ...rows.map(({ plane, tab, at }) => {
                  const host = HOSTS.find((h) => h.id === plane.host);
                  return (
                    <RecentRow
                      key={`${plane.id}/${tab.id}`}
                      slot={<SessionSlot kind={tab.kind} agentState={tab.agentState} />}
                      label={tab.label}
                      plane={plane.id}
                      chip={
                        grouped &&
                        host && (
                          <HostChip icon={host.icon} colour={host.colour} title={host.title} />
                        )
                      }
                      time={ago(at)}
                      current={plane === PLANES[0] && tab.id === "s2"}
                      onClose={() => {}}
                    />
                  );
                }),
              ];
            })
          : grouped
            ? hosts.map((host) => {
                const own = planes.filter((p) => p.host === host.id);
                return (
                  <HostSection
                    key={host.id}
                    label={host.label}
                    title={host.title}
                    icon={host.icon}
                    colour={host.colour}
                    state={host.state}
                    error={host.error}
                    planes={own.length}
                    collapsed={collapsed[host.id]}
                    onToggle={() => setCollapsed((c) => ({ ...c, [host.id]: !c[host.id] }))}
                    onRetry={() => {}}
                  >
                    {own.map((plane) => row(plane, PLANES.indexOf(plane)))}
                  </HostSection>
                );
              })
            : planes.map((plane) => row(plane, PLANES.indexOf(plane)))}
      </Sidebar>
    </div>
  );
}
