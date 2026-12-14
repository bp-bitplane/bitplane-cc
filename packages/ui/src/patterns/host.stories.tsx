import type { Meta, StoryObj } from "@storybook/react-vite";
import { GATEWAYS, HOSTS, PLANES, UNREACHABLE_GATEWAY } from "./fixtures";
import {
  BehindMark,
  type FilterGateway,
  HostCrumb,
  HostErrorBox,
  HostFilter,
  ReconnectingOverlay,
  StatusDot,
} from "./host";
import { PlaneRow } from "./plane-row";
import { Sidebar } from "./sidebar";

const meta: Meta = { title: "Patterns/Hosts" };
export default meta;

const FAILING: FilterGateway[] = [
  ...GATEWAYS.map((g) => ({
    ...g,
    hosts: g.hosts.map((h) => (h.id === "gpu-1" ? { ...h, state: "error" as const } : h)),
  })),
  UNREACHABLE_GATEWAY,
];

const ERRORS = (
  <>
    <HostErrorBox
      title="gpu-1 · via build"
      phase="connect"
      message="connection refused (os error 111)"
    />
    <HostErrorBox
      title="lab"
      phase="gateway"
      message="error sending request for url (http://lab.example.com:7420/hello)"
    />
  </>
);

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
    </div>
  ),
};

export const Filter: StoryObj = {
  render: () => (
    <div className="flex w-70 flex-col gap-2 bg-panel">
      <HostFilter gateways={GATEWAYS} />
      <HostFilter gateways={GATEWAYS} selected="build" />
      <HostFilter gateways={FAILING} errors={ERRORS} />
    </div>
  ),
};

export const FilterOpen: StoryObj = {
  render: () => (
    <div className="h-80 w-70 bg-panel">
      <HostFilter gateways={FAILING} open selected="build" />
    </div>
  ),
};

export const SidebarWithHosts: StoryObj = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <Sidebar
      className="h-screen"
      planesDir="~/planes"
      refreshedAt="14:02:11"
      hostFilter={<HostFilter gateways={FAILING} errors={ERRORS} />}
    >
      {PLANES.map((plane, i) => {
        const host = HOSTS.find((h) => h.id === plane.host);
        return (
          <PlaneRow
            key={plane.id}
            id={plane.id}
            kind={plane.kind}
            hostColour={host?.colour}
            hostTitle={host?.title}
            stale={plane.host === "gpu-1"}
            findings={plane.findings}
            tabs={plane.tabs}
            selected={i === 0}
          />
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
