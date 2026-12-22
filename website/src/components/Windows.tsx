import {
  AgentOverlay,
  PanelHeader,
  PlaneRow,
  Sidebar,
  SourceControlSection,
} from "@bitplane/ui/patterns";
import { AppShell, FakeTerminal, ToolActions } from "@bitplane/ui/screens";
import Stage from "./Stage";
import {
  CHECKOUT_REPOS,
  GATEWAYS,
  LOCAL_PLANES,
  PLANES,
  REDESIGN,
  TRAINING,
  WAITING,
} from "./sample";

export function HeroWindow() {
  return (
    <Stage width={1200} height={600} minScale={0.6}>
      <AppShell
        planes={PLANES}
        gateways={GATEWAYS}
        tool="source-control"
        toolActions={<ToolActions tool="source-control" />}
        toolPanel={<Repos />}
      >
        <FakeTerminal lines={REDESIGN} cursor={false} />
      </AppShell>
    </Stage>
  );
}

export function PlanesWindow() {
  return (
    <Stage width={580} height={440}>
      <Sidebar titlebarInset>
        {LOCAL_PLANES.map((plane, i) => (
          <PlaneRow
            key={plane.id}
            id={plane.id}
            tabs={plane.tabs}
            selected={i === 0}
            expanded={i === 0}
            currentTabId={plane.tabs[0]?.id}
          />
        ))}
      </Sidebar>
      <div className="flex min-w-0 flex-1 flex-col bg-panel">
        <PanelHeader title="Source control" />
        <Repos />
      </div>
    </Stage>
  );
}

export function AgentsWindow() {
  return (
    <Stage width={740} height={420}>
      <AppShell planes={PLANES} gateways={GATEWAYS} view="recent" activeTab="tests">
        <FakeTerminal lines={WAITING} cursor={false} />
      </AppShell>
    </Stage>
  );
}

export function SessionsWindow() {
  return (
    <Stage width={740} height={420}>
      <AppShell planes={RESTORED} gateways={GATEWAYS}>
        <FakeTerminal lines={REDESIGN.slice(0, -2)} cursor={false} />
        <AgentOverlay title="Claude exited" actionLabel="Resume" />
      </AppShell>
    </Stage>
  );
}

export function HostsWindow() {
  return (
    <Stage width={740} height={420}>
      <AppShell planes={PLANES} gateways={GATEWAYS} plane="train-embeddings">
        <FakeTerminal lines={TRAINING} />
      </AppShell>
    </Stage>
  );
}

function Repos() {
  return (
    <div className="h-full overflow-hidden">
      {CHECKOUT_REPOS.map((repo) => (
        <SourceControlSection key={repo.name} {...repo} />
      ))}
    </div>
  );
}

const RESTORED = LOCAL_PLANES.map((plane) => ({
  ...plane,
  tabs: plane.tabs.map((tab) =>
    tab.id === "redesign" ? { ...tab, agentState: "exited" as const } : tab,
  ),
}));
