import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "#components/button";
import { Banner } from "./banner";
import { EmptyState } from "./empty-state";

const meta: Meta = {
  title: "Patterns/Empty states and banners",
  parameters: { layout: "fullscreen" },
};
export default meta;

export const Empty: StoryObj = {
  render: () => (
    <div className="flex h-screen">
      <EmptyState title="No planes yet" actions={<Button variant="primary">Create plane</Button>}>
        A plane is a named set of git worktrees you work on together.
      </EmptyState>
    </div>
  ),
};

export const Loading: StoryObj = {
  render: () => (
    <div className="flex h-screen">
      <EmptyState tone="loading" title="Listing files…" />
    </div>
  ),
};

export const ErrorState: StoryObj = {
  name: "Error",
  render: () => (
    <div className="flex h-screen">
      <EmptyState tone="error" title="Couldn't list planes" actions={<Button>Retry</Button>}>
        <code className="font-mono text-sm">bp list exited with status 2</code>
      </EmptyState>
    </div>
  ),
};

export const Banners: StoryObj = {
  render: () => (
    <div className="flex flex-col">
      <Banner tone="warning">Restarting the session daemon…</Banner>
      <Banner tone="warning" actions={[{ label: "Restart now", onClick: () => {} }]}>
        A newer session daemon is waiting; switching restarts every session.
      </Banner>
      <Banner
        tone="warning"
        actions={[{ label: "View log", onClick: () => {} }]}
        onDismiss={() => {}}
      >
        Post-create script failed.
      </Banner>
      <Banner tone="destructive" actions={[{ label: "Retry", onClick: () => {} }]}>
        Couldn't start the session daemon: socket in use.
      </Banner>
      <Banner tone="destructive">
        <strong>old-spike</strong>'s plane root no longer exists. Its sessions keep running; new
        sessions are disabled.
      </Banner>
      <Banner tone="destructive" onDismiss={() => {}}>
        The agent's last turn failed (overloaded): try again in a minute.
      </Banner>
    </div>
  ),
};
