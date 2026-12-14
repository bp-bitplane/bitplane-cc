import { type FilterGateway, HostErrorBox, ReconnectingOverlay } from "../../src/patterns";
import { GATEWAYS, PLANES, UNREACHABLE_GATEWAY } from "../../src/patterns/fixtures";
import { AppShell } from "../shell";
import { FakeTerminal } from "../stand-ins/FakeTerminal";
import type { Screen } from "./screen";

const GROUP = "Hosts";

export const screens: Screen[] = [
  {
    id: "hosts/all",
    group: GROUP,
    title: "All hosts",
    render: () => (
      <AppShell activeTab="s1">
        <FakeTerminal />
      </AppShell>
    ),
  },
  {
    id: "hosts/filter-open",
    group: GROUP,
    title: "Host filter open",
    render: () => (
      <AppShell gateways={FAILING} hostFilterOpen hostErrors={ERRORS} activeTab="s1">
        <FakeTerminal />
      </AppShell>
    ),
  },
  {
    id: "hosts/filtered",
    group: GROUP,
    title: "Filtered to one host, remote plane",
    render: () => (
      <AppShell hostFilter="build" plane="train-embeddings">
        <FakeTerminal />
      </AppShell>
    ),
  },
  {
    id: "hosts/errors",
    group: GROUP,
    title: "Failing host and unreachable gateway",
    render: () => (
      <AppShell gateways={FAILING} hostErrors={ERRORS} planes={STALE} activeTab="s1">
        <FakeTerminal />
      </AppShell>
    ),
  },
  {
    id: "hosts/reconnecting",
    group: GROUP,
    title: "Session reconnecting",
    render: () => (
      <AppShell plane="train-embeddings">
        <div className="relative flex min-h-0 flex-1 flex-col">
          <FakeTerminal cursor={false} />
          <ReconnectingOverlay>Reconnecting to build…</ReconnectingOverlay>
        </div>
      </AppShell>
    ),
  },
  {
    id: "hosts/restarting",
    group: GROUP,
    title: "Session while its daemon restarts",
    render: () => (
      <AppShell activeTab="s1">
        <div className="relative flex min-h-0 flex-1 flex-col">
          <FakeTerminal cursor={false} />
          <ReconnectingOverlay>Restarting daemon…</ReconnectingOverlay>
        </div>
      </AppShell>
    ),
  },
];

const FAILING: FilterGateway[] = [
  ...GATEWAYS.map((g) => ({
    ...g,
    hosts: g.hosts.map((h) => (h.id === "gpu-1" ? { ...h, state: "error" as const } : h)),
  })),
  UNREACHABLE_GATEWAY,
];

const STALE = PLANES.map((p) => (p.host === "gpu-1" ? { ...p, stale: true } : p));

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
