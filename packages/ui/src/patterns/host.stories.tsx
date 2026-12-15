import type { Meta, StoryObj } from "@storybook/react-vite";
import { GATEWAYS, HOSTS, PLANES, UNREACHABLE_GATEWAY } from "./fixtures";
import {
  BehindMark,
  type FilterGateway,
  HOST_ICONS,
  HostAlert,
  HostChip,
  HostCrumb,
  HostFilter,
  hostColour,
  ReconnectingOverlay,
  StatusDot,
} from "./host";
import { HostSection } from "./host-section";
import { PlaneRow } from "./plane-row";
import { Sidebar } from "./sidebar";

const meta: Meta = { title: "Patterns/Hosts" };
export default meta;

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

export const States: StoryObj = {
  render: () => (
    <div className="flex flex-col gap-2">
      {(["ready", "connecting", "restarting", "error", "unreachable", "unknown"] as const).map(
        (state) => (
          <span key={state} className="flex items-center gap-2">
            <StatusDot state={state} />
            {state}
          </span>
        ),
      )}
      <span className="flex items-center gap-2">
        build <BehindMark version="0.10.0" />
      </span>
      <span className="flex items-center gap-2">
        gpu-1 <HostAlert host="gpu-1" error={ERROR} onRetry={() => {}} />
      </span>
    </div>
  ),
};

export const Chips: StoryObj = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      {[...Object.keys(HOST_ICONS), "letter-a", "letter-k", "letter-z"].map((icon, i) => (
        <span key={icon} className="flex items-center gap-1.5 text-sm">
          <HostChip icon={icon} colour={hostColour(i)} title={icon} />
          {icon}
        </span>
      ))}
    </div>
  ),
};

export const Filter: StoryObj = {
  render: () => (
    <div className="flex w-70 flex-col items-end gap-2 bg-panel p-2">
      <HostFilter gateways={GATEWAYS} />
      <HostFilter gateways={GATEWAYS} selected="build" />
      <HostFilter
        gateways={FAILING}
        alert={<HostAlert host="gpu-1" error={ERROR} onRetry={() => {}} />}
      />
    </div>
  ),
};

export const FilterOpen: StoryObj = {
  render: () => (
    <div className="flex h-80 w-70 justify-end bg-panel p-2">
      <HostFilter gateways={FAILING} open selected="build" />
    </div>
  ),
};

export const SidebarWithHosts: StoryObj = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <Sidebar className="h-screen" hostFilter={<HostFilter gateways={FAILING} />}>
      {HOSTS.map((host) => {
        const planes = PLANES.filter((plane) => plane.host === host.id);
        const failing = FAILING.flatMap((g) => g.hosts).find((h) => h.id === host.id);
        return (
          <HostSection
            key={host.id}
            label={host.label}
            title={host.title}
            icon={host.icon}
            colour={host.colour}
            state={failing?.state ?? host.state}
            error={failing?.error}
            planes={planes.length}
            onRetry={() => {}}
          >
            {planes.map((plane, i) => (
              <PlaneRow
                key={plane.id}
                id={plane.id}
                kind={plane.kind}
                hostTitle={host.title}
                stale={plane.host === "gpu-1"}
                findings={plane.findings}
                tabs={plane.tabs}
                selected={host.id === "mac" && i === 0}
              />
            ))}
          </HostSection>
        );
      })}
    </Sidebar>
  ),
};

export const Crumb: StoryObj = {
  render: () => (
    <div className="flex h-bar w-160 items-center border-b">
      <HostCrumb
        plane="train-embeddings"
        host="build · via build"
        icon={HOSTS[1]?.icon ?? "server"}
        colour={HOSTS[1]?.colour ?? ""}
      />
    </div>
  ),
};

export const Reconnecting: StoryObj = {
  render: () => (
    <div className="relative h-40 w-120 bg-terminal-background font-mono text-terminal-foreground">
      $ pnpm dev
      <ReconnectingOverlay>Reconnecting to build…</ReconnectingOverlay>
    </div>
  ),
};
