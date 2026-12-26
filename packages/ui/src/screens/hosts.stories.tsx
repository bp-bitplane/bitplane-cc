import type { Meta, StoryObj } from "@storybook/react-vite";
import { type FilterGateway, ReconnectingOverlay } from "../patterns";
import { GATEWAYS, PLANES, UNREACHABLE_GATEWAY } from "../patterns/fixtures";
import { AppShell, WindowFrame } from "./shell";
import { FakeTerminal } from "./stand-ins/FakeTerminal";

const meta: Meta = {
  title: "Screens/Hosts",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const All: StoryObj = {
  name: "All hosts",
  render: () => (
    <AppShell activeTab="s1">
      <FakeTerminal />
    </AppShell>
  ),
};

export const FilterOpen: StoryObj = {
  name: "Host filter open",
  render: () => (
    <AppShell gateways={FAILING} hostFilterOpen activeTab="s1">
      <FakeTerminal />
    </AppShell>
  ),
};

export const Recent: StoryObj = {
  name: "Recent sessions",
  render: () => (
    <AppShell gateways={FAILING} planes={STALE} view="recent" activeTab="s2">
      <FakeTerminal />
    </AppShell>
  ),
};

export const Filtered: StoryObj = {
  name: "Filtered to one host, remote plane",
  render: () => (
    <AppShell hostFilter="build" plane="train-embeddings">
      <FakeTerminal />
    </AppShell>
  ),
};

/** A gateway with one host: its planes are flat, without a host section. */
export const SingleHost: StoryObj = {
  name: "Single host",
  render: () => (
    <AppShell gateways={SINGLE} planes={PLANES.filter((p) => p.host === "mac")} activeTab="s1">
      <FakeTerminal />
    </AppShell>
  ),
};

export const Errors: StoryObj = {
  name: "Failing host and unreachable gateway",
  render: () => (
    <AppShell gateways={FAILING} planes={STALE} activeTab="s1">
      <FakeTerminal />
    </AppShell>
  ),
};

export const Reconnecting: StoryObj = {
  name: "Session reconnecting",
  render: () => (
    <AppShell plane="train-embeddings">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <FakeTerminal cursor={false} />
        <ReconnectingOverlay>Reconnecting to build…</ReconnectingOverlay>
      </div>
    </AppShell>
  ),
};

export const Restarting: StoryObj = {
  name: "Session while its daemon restarts",
  render: () => (
    <AppShell activeTab="s1">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <FakeTerminal cursor={false} />
        <ReconnectingOverlay>Restarting daemon…</ReconnectingOverlay>
      </div>
    </AppShell>
  ),
};

const FAILING: FilterGateway[] = [
  ...GATEWAYS.map((g) => ({
    ...g,
    hosts: g.hosts.map((h) =>
      h.id === "gpu-1"
        ? {
            ...h,
            state: "error" as const,
            error: { phase: "connect", message: "connection refused (os error 111)" },
          }
        : h,
    ),
  })),
  UNREACHABLE_GATEWAY,
];

const SINGLE: FilterGateway[] = (GATEWAYS[0] ? [GATEWAYS[0]] : []).map((g) => ({
  ...g,
  hosts: g.hosts.filter((h) => h.id === "mac"),
}));

const STALE = PLANES.map((p) => (p.host === "gpu-1" ? { ...p, stale: true } : p));
