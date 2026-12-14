import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileText } from "lucide-react";
import { KindIcon } from "./kind-icon";
import { type AgentState, SessionSlot } from "./session-slot";
import { Tab, TabBar, TabRenameInput } from "./tab";

const meta: Meta = { title: "Patterns/Sessions and tabs" };
export default meta;

const STATES: AgentState[] = ["idle", "busy", "waiting", "resuming", "exited"];

export const KindIcons: StoryObj = {
  render: () => (
    <div className="flex items-center gap-4 text-sm">
      {([null, "claude", "codex"] as const).map((kind) => (
        <span key={String(kind)} className="flex items-center gap-1.5">
          <KindIcon kind={kind} /> {kind ?? "terminal"}
        </span>
      ))}
    </div>
  ),
};

export const AgentStates: StoryObj = {
  render: () => (
    <div className="flex items-center gap-5 text-sm">
      {STATES.map((state) => (
        <span key={state} className="flex items-center gap-2">
          <SessionSlot kind="claude" agentState={state} /> {state}
        </span>
      ))}
      <span className="flex items-center gap-2">
        <SessionSlot kind="claude" agentState="busy" number={2} /> ⌘ held
      </span>
    </div>
  ),
};

export const TabBarStates: StoryObj = {
  name: "Tab bar",
  parameters: { layout: "fullscreen" },
  render: () => (
    <TabBar onNewSession={() => {}}>
      <Tab label="zsh" suffix="pnpm dev" slot={<SessionSlot kind={null} />} onClose={() => {}} />
      <Tab
        label="Refactor theme"
        active
        slot={<SessionSlot kind="claude" agentState="busy" />}
        onClose={() => {}}
      />
      <Tab
        label="Review MR"
        slot={<SessionSlot kind="claude" agentState="waiting" />}
        onClose={() => {}}
      />
      <Tab
        label="theme.css"
        preview
        slot={<FileText size={14} className="shrink-0" aria-hidden />}
        onClose={() => {}}
      />
      <Tab
        label="a-very-long-session-name-that-truncates-in-the-tab-bar"
        slot={<SessionSlot kind={null} />}
        onClose={() => {}}
      />
    </TabBar>
  ),
};

export const TabBarNumbered: StoryObj = {
  name: "Tab bar, ⌘ held",
  parameters: { layout: "fullscreen" },
  render: () => (
    <TabBar onNewSession={() => {}}>
      {["zsh", "Refactor theme", "Review MR"].map((label, i) => (
        <Tab
          key={label}
          label={label}
          active={i === 1}
          slot={<SessionSlot kind={i ? "claude" : null} number={i + 1} />}
        />
      ))}
    </TabBar>
  ),
};

export const TabBarRenaming: StoryObj = {
  name: "Tab bar, renaming a tab",
  parameters: { layout: "fullscreen" },
  render: () => (
    <TabBar onNewSession={() => {}} newSessionDisabled>
      <Tab
        label="zsh"
        active
        slot={<SessionSlot kind={null} />}
        editor={<TabRenameInput aria-label="Rename 1 · zsh" placeholder="zsh" />}
        onClose={() => {}}
      />
      <Tab label="Review MR" slot={<SessionSlot kind="claude" agentState="idle" />} />
    </TabBar>
  ),
};
