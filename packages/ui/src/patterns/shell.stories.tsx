import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "#components/button";
import { Banner } from "./banner";
import { EmptyState } from "./empty-state";
import { PLANE_TABS, PLANES } from "./fixtures";
import { MainArea } from "./main-area";
import { PlaneRow } from "./plane-row";
import { AgentOverlay, ExitedBar } from "./session-end";
import { SessionSlot } from "./session-slot";
import { Sidebar } from "./sidebar";
import { Tab, TabBar } from "./tab";

const meta: Meta = { title: "Patterns/Shell", parameters: { layout: "fullscreen" } };
export default meta;

const SHORTCUTS = { refresh: "⌘⇧R", createPlane: "⌘⇧N", settings: "⌘,", view: "⌘⇧H" };

export const SidebarFrame: StoryObj = {
  name: "Sidebar",
  render: () => (
    <div className="flex h-screen">
      <Sidebar refreshTitle="~/planes · refreshed 14:02:11" shortcuts={SHORTCUTS}>
        {PLANES.map((plane, i) => (
          <PlaneRow
            key={plane.id}
            id={plane.id}
            kind={plane.kind}
            findings={plane.findings}
            tabs={plane.tabs}
            selected={i === 0}
            expanded={i === 0}
            currentTabId="s2"
          />
        ))}
      </Sidebar>
    </div>
  ),
};

export const SidebarMacWithWarning: StoryObj = {
  name: "Sidebar (macOS title bar, env warning)",
  render: () => (
    <div className="flex h-screen">
      <Sidebar
        titlebarInset
        envWarning="Login-shell environment failed on mac: timed out after 5s; its sessions use the daemon's own environment."
      >
        <PlaneRow id="bitplane-cc-refactor" kind="ready" tabs={[]} />
      </Sidebar>
    </div>
  ),
};

export const MainAreaWithBanners: StoryObj = {
  name: "MainArea with banners",
  render: () => (
    <div className="flex h-screen">
      <MainArea
        tabBar={
          <TabBar onNewSession={() => {}}>
            {PLANE_TABS.slice(0, 2).map((tab, i) => (
              <Tab
                key={tab.id}
                label={tab.label}
                active={i === 0}
                slot={<SessionSlot kind={tab.kind} agentState={tab.agentState} />}
              />
            ))}
          </TabBar>
        }
        banners={
          <>
            <Banner tone="warning">Restarting the session daemon…</Banner>
            <Banner tone="destructive" actions={[{ label: "Retry", onClick: () => {} }]}>
              Couldn't start the session daemon.
            </Banner>
          </>
        }
      >
        <div className="flex-1 bg-terminal-background" />
      </MainArea>
    </div>
  ),
};

export const MainAreaEmpty: StoryObj = {
  name: "MainArea (drag strip, empty)",
  render: () => (
    <div className="flex h-screen">
      <MainArea dragStrip>
        <EmptyState title="Select a plane">
          Pick a plane in the sidebar to see its sessions.
        </EmptyState>
      </MainArea>
    </div>
  ),
};

export const Exited: StoryObj = {
  name: "ExitedBar",
  render: () => (
    <div className="flex h-screen flex-col">
      <div className="flex-1" />
      <ExitedBar message="[process exited with code 130]" onRestart={() => {}} onClose={() => {}} />
      <div className="h-4" />
      <ExitedBar message="spawn zsh: No such file or directory" failed />
      <div className="h-4" />
      <ExitedBar message="[process exited with code 0]" gone />
    </div>
  ),
};

export const AgentEnded: StoryObj = {
  name: "AgentOverlay",
  render: () => (
    <div className="grid h-screen grid-cols-2">
      <div className="relative">
        <AgentOverlay title="Claude exited (code 1)" actionLabel="Resume" />
      </div>
      <div className="relative">
        <AgentOverlay
          title="Claude couldn't start"
          error="claude: command not found (PATH=/usr/bin:/bin)"
          actionLabel="Retry"
        />
      </div>
    </div>
  ),
};

export const ScreenActions: StoryObj = {
  name: "MainArea screen with actions",
  render: () => (
    <div className="flex h-screen">
      <MainArea dragStrip>
        <EmptyState title="No planes yet" actions={<Button variant="primary">Create plane</Button>}>
          Planes live in ~/planes.
        </EmptyState>
      </MainArea>
    </div>
  ),
};
