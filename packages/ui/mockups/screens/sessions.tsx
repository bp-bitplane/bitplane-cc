import type { ReactNode } from "react";
import { AgentOverlay, ExitedBar, SourceControlSection } from "../../src/patterns";
import { BITPLANE_CC_REPO } from "../../src/patterns/fixtures";
import { ToolActions } from "../parts";
import { AppShell } from "../shell";
import { CLAUDE, EXITED, FakeTerminal } from "../stand-ins/FakeTerminal";
import type { Screen } from "./screen";

export const screens: Screen[] = [
  {
    id: "sessions/shell",
    group: "Sessions",
    title: "Shell session with Source control",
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
  },
  {
    id: "sessions/agent-busy",
    group: "Sessions",
    title: "Claude agent busy",
    render: () => (
      <AppShell plane={PLANE} activeTab="s2">
        <TerminalPane lines={CLAUDE} cursor={false} />
      </AppShell>
    ),
  },
  {
    id: "sessions/agent-waiting",
    group: "Sessions",
    title: "Claude agent waiting",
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
  },
  {
    id: "sessions/shell-exited",
    group: "Sessions",
    title: "Shell exited",
    render: () => (
      <AppShell plane={PLANE} activeTab="s1">
        <TerminalPane lines={EXITED} cursor={false}>
          <ExitedBar message="[process exited with code 1]" onRestart={noop} onClose={noop} />
        </TerminalPane>
      </AppShell>
    ),
  },
  {
    id: "sessions/shell-spawn-failed",
    group: "Sessions",
    title: "Shell couldn't start",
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
  },
  {
    id: "sessions/claude-exited",
    group: "Sessions",
    title: "Claude exited",
    render: () => (
      <AppShell plane={PLANE} activeTab="s4">
        <TerminalPane lines={CLAUDE.slice(0, 11)} cursor={false}>
          <AgentOverlay title="Claude exited (code 1)" actionLabel="Resume" />
        </TerminalPane>
      </AppShell>
    ),
  },
  {
    id: "sessions/claude-spawn-failed",
    group: "Sessions",
    title: "Claude couldn't start",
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
  },
  {
    id: "sessions/numbered",
    group: "Sessions",
    title: "⌘ held: numbered tabs",
    render: () => (
      <AppShell plane={PLANE} activeTab="s2" numbered>
        <TerminalPane lines={CLAUDE} cursor={false} />
      </AppShell>
    ),
  },
  {
    id: "sessions/env-warning",
    group: "Sessions",
    title: "Login-shell environment warning",
    render: () => (
      <AppShell
        plane={PLANE}
        activeTab="s1"
        envWarning="Login-shell environment timed out after 5s; sessions use cc's own environment."
      >
        <TerminalPane />
      </AppShell>
    ),
  },
];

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
