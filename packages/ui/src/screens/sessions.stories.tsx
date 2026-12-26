import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { AgentOverlay, ExitedBar, SourceControlSection } from "../patterns";
import { BITPLANE_CC_REPO } from "../patterns/fixtures";
import { ToolActions } from "./parts";
import { AppShell, WindowFrame } from "./shell";
import { CLAUDE, EXITED, FakeTerminal } from "./stand-ins/FakeTerminal";

const meta: Meta = {
  title: "Screens/Sessions",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const Shell: StoryObj = {
  name: "Shell session with Source control",
  render: () => (
    <AppShell
      plane={PLANE}
      activeTab="s1"
      tool="source-control"
      toolActions={<ToolActions tool="source-control" />}
      toolPanel={sourceControl}
    >
      <TerminalPane />
    </AppShell>
  ),
};

export const AgentBusy: StoryObj = {
  name: "Claude agent busy",
  render: () => (
    <AppShell plane={PLANE} activeTab="s2">
      <TerminalPane lines={CLAUDE} cursor={false} />
    </AppShell>
  ),
};

export const AgentWaiting: StoryObj = {
  name: "Claude agent waiting",
  render: () => (
    <AppShell plane={PLANE} activeTab="s3">
      <TerminalPane
        lines={[
          ...CLAUDE.slice(0, 11),
          [[""]],
          [
            ["╭─ ", 8],
            ["Bash command", 3],
            [" ──────────────────────────────╮", 8],
          ],
          [["│ ", 8], ["pnpm --filter @bitplane/ui test"]],
          [
            ["│ ", 8],
            ["Do you want to proceed?", 15],
          ],
          [
            ["│ ", 8],
            ["❯ 1. Yes", 6],
          ],
          [
            ["│ ", 8],
            ["  2. No, and tell Claude what to do differently", 8],
          ],
          [["╰──────────────────────────────────────────────╯", 8]],
        ]}
        cursor={false}
      />
    </AppShell>
  ),
};

export const ShellExited: StoryObj = {
  name: "Shell exited",
  render: () => (
    <AppShell plane={PLANE} activeTab="s1">
      <TerminalPane lines={EXITED} cursor={false}>
        <ExitedBar message="[process exited with code 1]" onRestart={noop} onClose={noop} />
      </TerminalPane>
    </AppShell>
  ),
};

export const ShellSpawnFailed: StoryObj = {
  name: "Shell couldn't start",
  render: () => (
    <AppShell plane={PLANE} activeTab="s1">
      <TerminalPane lines={[]} cursor={false}>
        <ExitedBar
          failed
          message="spawn /bin/zshh: No such file or directory (os error 2)"
          onRestart={noop}
          onClose={noop}
        />
      </TerminalPane>
    </AppShell>
  ),
};

export const ClaudeExited: StoryObj = {
  name: "Claude exited",
  render: () => (
    <AppShell plane={PLANE} activeTab="s4">
      <TerminalPane lines={CLAUDE.slice(0, 11)} cursor={false}>
        <AgentOverlay title="Claude exited (code 1)" actionLabel="Resume" />
      </TerminalPane>
    </AppShell>
  ),
};

export const ClaudeSpawnFailed: StoryObj = {
  name: "Claude couldn't start",
  render: () => (
    <AppShell plane={PLANE} activeTab="s4">
      <TerminalPane lines={[]} cursor={false}>
        <AgentOverlay
          title="Claude couldn't start"
          error="spawn claude: No such file or directory (os error 2)"
          actionLabel="Retry"
        />
      </TerminalPane>
    </AppShell>
  ),
};

/** A status newer than cc: the session shows as running, with no bar. */
export const UnknownStatus: StoryObj = {
  name: "Unknown session status",
  render: () => (
    <AppShell plane={PLANE} activeTab="s1">
      <TerminalPane />
    </AppShell>
  ),
};

export const Numbered: StoryObj = {
  name: "⌘ held: numbered tabs",
  render: () => (
    <AppShell plane={PLANE} activeTab="s2" numbered>
      <TerminalPane lines={CLAUDE} cursor={false} />
    </AppShell>
  ),
};

export const EnvWarning: StoryObj = {
  name: "Login-shell environment warning",
  render: () => (
    <AppShell
      plane={PLANE}
      activeTab="s1"
      envWarning="Login-shell environment failed on mac: timed out after 5s; its sessions use the daemon's own environment."
    >
      <TerminalPane />
    </AppShell>
  ),
};

/** The terminal area: the transcript with an overlay or bar on top, as TerminalStack stacks them. */
function TerminalPane({
  children,
  ...props
}: Parameters<typeof FakeTerminal>[0] & { children?: ReactNode }) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <FakeTerminal {...props} />
      {children}
    </div>
  );
}

function noop() {}

const PLANE = "bitplane-cc-refactor";

const sourceControl = (
  <div className="h-full overflow-auto">
    <SourceControlSection {...BITPLANE_CC_REPO} />
    <SourceControlSection name="bitplane-sessiond" branch="main" behind={3} groups={[]} />
  </div>
);
