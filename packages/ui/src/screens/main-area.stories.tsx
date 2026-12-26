import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "../index";
import { CreateProgress, EmptyState, FailureEnvelope } from "../patterns";
import { CREATE_LOG, CREATE_PHASES, PLANES } from "../patterns/fixtures";
import { AppShell, WindowFrame } from "./shell";

const meta: Meta = {
  title: "Screens/Main area",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const BpUnavailable: StoryObj = {
  name: "bp isn't available",
  render: () => (
    <AppShell planes={[]} plane={null}>
      <EmptyState tone="error" title="bp isn't available">
        <p>bp not found on PATH. Install bitplane, or set bp_path in cc's settings.</p>
      </EmptyState>
    </AppShell>
  ),
};

export const GitMissing: StoryObj = {
  name: "git is missing or too old",
  render: () => (
    <AppShell planes={[]} plane={null}>
      <EmptyState tone="error" title="git is missing or too old" actions={retry}>
        <p>git version 2.30.1 found at /usr/bin/git.</p>
        <p>bp needs git 2.36 or newer.</p>
      </EmptyState>
    </AppShell>
  ),
};

export const ListFailed: StoryObj = {
  name: "Couldn't list planes",
  render: () => (
    <AppShell planes={[]} plane={null}>
      <EmptyState tone="error" title="Couldn't list planes" actions={retry}>
        <p>bp list exited with code 2: config error in ~/.config/bitplane/config.toml line 4</p>
      </EmptyState>
    </AppShell>
  ),
};

export const NoPlanes: StoryObj = {
  name: "No planes yet",
  render: () => (
    <AppShell planes={[]} plane={null}>
      <EmptyState title="No planes yet" actions={createButton}>
        <p>
          Nothing in ~/planes. Create your first plane, or create one with bp in a terminal; it
          appears here automatically.
        </p>
      </EmptyState>
    </AppShell>
  ),
};

export const PlanesDirMissing: StoryObj = {
  name: "Planes directory not found",
  render: () => (
    <AppShell planes={[]} plane={null}>
      <EmptyState title="Planes directory not found" actions={createButton}>
        <p>
          ~/planes doesn't exist. Create a plane to create it, or set planes_dir in bitplane config.
        </p>
      </EmptyState>
    </AppShell>
  ),
};

export const SelectPlane: StoryObj = {
  name: "Select a plane",
  render: () => (
    <AppShell plane={null}>
      <EmptyState title="Select a plane">
        <p>Pick a plane in the sidebar, or press ⌘P to switch to one.</p>
      </EmptyState>
    </AppShell>
  ),
};

export const Creating: StoryObj = {
  name: "Creating a plane",
  render: () => (
    <AppShell plane="new-plane">
      <CreateProgress
        title="Creating new-plane…"
        phases={CREATE_PHASES}
        current={2}
        log={CREATE_LOG}
        startedBy="cc"
        actions={<Button>Cancel</Button>}
      />
    </AppShell>
  ),
};

export const CreateFailed: StoryObj = {
  name: "Creating a plane failed",
  render: () => (
    <AppShell plane="new-plane">
      <CreateProgress
        title="new-plane wasn't created"
        log={CREATE_LOG}
        startedBy="cc"
        failure={
          <FailureEnvelope
            message="Fetching @bp/bitplane-cc failed"
            details={["git fetch exited with 128", "Permission denied (publickey)"]}
            remedy="Check your SSH key, then try again."
          />
        }
        actions={<Button>Dismiss</Button>}
      />
    </AppShell>
  ),
};

export const PlaneGone: StoryObj = {
  name: "Plane is gone",
  render: () => (
    <AppShell
      planes={PLANES.map((p) => (p.id === "old-spike" ? { ...p, tabs: [] } : p))}
      plane="old-spike"
    >
      <EmptyState title="old-spike is gone">
        <p>Its plane root no longer exists and it has no running sessions.</p>
      </EmptyState>
    </AppShell>
  ),
};

export const NoSessions: StoryObj = {
  name: "No sessions in plane",
  render: () => (
    <AppShell plane="fix-login">
      <EmptyState
        title="No sessions in fix-login"
        actions={<Button variant="primary">New session</Button>}
      >
        <p>Press ⌘T to start a terminal or an agent in the plane.</p>
      </EmptyState>
    </AppShell>
  ),
};

const createButton = <Button variant="primary">Create plane (⌘⇧N)</Button>;
const retry = <Button>Retry</Button>;
