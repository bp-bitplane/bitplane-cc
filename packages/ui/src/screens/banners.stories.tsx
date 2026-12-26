import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { Banner } from "../patterns";
import { AppShell, WindowFrame } from "./shell";
import { FakeTerminal } from "./stand-ins/FakeTerminal";

const meta: Meta = {
  title: "Screens/Banners",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const DaemonRestarting: StoryObj = {
  name: "Daemon restarting",
  render: () => (
    <WithBanners>
      (
      <Banner key="b" tone="warning">
        Restarting the session daemon…
      </Banner>
      )
    </WithBanners>
  ),
};

export const DaemonFailed: StoryObj = {
  name: "Local gateway unreachable",
  render: () => (
    <WithBanners>
      (
      <Banner key="b" tone="destructive" actions={[{ label: "Retry now", onClick: noop }]}>
        Couldn't reach the local gateway: connection refused (os error 61) Log:
        ~/Library/Logs/bitplane/bpg-server.log
      </Banner>
      )
    </WithBanners>
  ),
};

export const GatewayUnreachable: StoryObj = {
  name: "Remote gateway unreachable",
  render: () => (
    <WithBanners plane="train-embeddings">
      (
      <Banner key="b" tone="destructive" actions={[{ label: "Retry now", onClick: noop }]}>
        Couldn't reach the gateway build: error sending request for url
        (http://build.lan:7420/hello)
      </Banner>
      )
    </WithBanners>
  ),
};

export const DaemonUnreachable: StoryObj = {
  name: "Session daemon unreachable",
  render: () => (
    <WithBanners>
      (
      <Banner key="b" tone="destructive" actions={[{ label: "Retry now", onClick: noop }]}>
        Couldn't reach the session daemon: the daemon closed the connection (4004)
      </Banner>
      )
    </WithBanners>
  ),
};

export const DaemonRestartFailed: StoryObj = {
  name: "Daemon restart failed",
  render: () => (
    <WithBanners>
      (
      <Banner key="b" tone="destructive" actions={[{ label: "Retry", onClick: noop }]}>
        Restart failed: the new daemon exited with code 1
      </Banner>
      )
    </WithBanners>
  ),
};

export const ModuleUnavailable: StoryObj = {
  name: "Module unavailable",
  render: () => (
    <WithBanners>
      (
      <Banner key="b" tone="warning" actions={[{ label: "Restart daemon", onClick: noop }]}>
        <strong>plane</strong> unavailable: bp not found on PATH
      </Banner>
      )
    </WithBanners>
  ),
};

export const ModuleUnavailableUserRun: StoryObj = {
  name: "Module unavailable, user-run daemon",
  render: () => (
    <WithBanners plane="train-embeddings">
      (
      <Banner key="b" tone="warning" hint="This daemon is run on the host; restart it there">
        <strong>git</strong> unavailable: git 2.30 is older than 2.38
      </Banner>
      )
    </WithBanners>
  ),
};

export const PostCreateFailed: StoryObj = {
  name: "Post-create script failed",
  render: () => (
    <WithBanners>
      (
      <Banner
        key="b"
        tone="warning"
        actions={[{ label: "View log", onClick: noop }]}
        onDismiss={noop}
      >
        Post-create script failed.
      </Banner>
      )
    </WithBanners>
  ),
};

export const HooksBlocked: StoryObj = {
  name: "Claude Code's hooks blocked",
  render: () => (
    <WithBanners>
      (
      <Banner key="b" tone="destructive">
        Claude Code's hooks are blocked by its settings (<code>disableAllHooks</code> or{" "}
        <code>allowManagedHooksOnly</code>), so this agent's state is polled and may lag a few
        seconds.
      </Banner>
      )
    </WithBanners>
  ),
};

export const AgentTurnFailed: StoryObj = {
  name: "Agent's last turn failed",
  render: () => (
    <WithBanners>
      (
      <Banner key="b" tone="destructive">
        The agent's last turn failed (rate_limit): Usage limit reached; resets at 15:00
      </Banner>
      )
    </WithBanners>
  ),
};

export const PlaneRootMissing: StoryObj = {
  name: "Plane root no longer exists",
  render: () => (
    <WithBanners plane="old-spike">
      (
      <Banner key="b" tone="destructive">
        <strong>old-spike</strong>'s plane root no longer exists. Its sessions keep running; new
        sessions are disabled.
      </Banner>
      )
    </WithBanners>
  ),
};

export const Notice: StoryObj = {
  name: "Generic notice",
  render: () => (
    <WithBanners>
      (
      <Banner key="b" tone="destructive" onDismiss={noop}>
        Couldn't open the file in VS Code: code not found on PATH
      </Banner>
      )
    </WithBanners>
  ),
};

export const Stacked: StoryObj = {
  name: "Three banners stacked",
  render: () => (
    <WithBanners>
      (
      <Banner tone="warning" actions={[{ label: "Restart daemon", onClick: noop }]}>
        <strong>plane</strong> unavailable: bp not found on PATH
      </Banner>
      <Banner tone="warning" actions={[{ label: "View log", onClick: noop }]} onDismiss={noop}>
        Post-create script failed.
      </Banner>
      <Banner tone="destructive" onDismiss={noop}>
        Couldn't open the file in VS Code: code not found on PATH
      </Banner>
      )
    </WithBanners>
  ),
};

function WithBanners({
  plane = "bitplane-cc-refactor",
  children,
}: {
  plane?: string;
  children: ReactNode;
}) {
  return (
    <AppShell plane={plane} activeTab="s1" banners={children}>
      <FakeTerminal />
    </AppShell>
  );
}

function noop() {}
