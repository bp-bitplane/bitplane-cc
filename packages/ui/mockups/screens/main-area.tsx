import type { ReactNode } from "react";
import { Button } from "../../src";
import { Banner, CreateProgress, EmptyState, FailureEnvelope } from "../../src/patterns";
import { CREATE_LOG, CREATE_PHASES, PLANES } from "../../src/patterns/fixtures";
import { AppShell } from "../shell";
import { FakeTerminal } from "../stand-ins/FakeTerminal";
import type { Screen } from "./screen";

export const screens: Screen[] = [
  {
    id: "main/bp-unavailable",
    group: "Main area",
    title: "bp isn't available",
    render: () => (
      <AppShell planes={[]} plane={null}>
        <EmptyState tone="error" title="bp isn't available">
          <p>bp not found on PATH. Install bitplane, or set bp_path in cc's settings.</p>
        </EmptyState>
      </AppShell>
    ),
  },
  {
    id: "main/git-missing",
    group: "Main area",
    title: "git is missing or too old",
    render: () => (
      <AppShell planes={[]} plane={null}>
        <EmptyState tone="error" title="git is missing or too old" actions={retry}>
          <p>git version 2.30.1 found at /usr/bin/git.</p>
          <p>bp needs git 2.36 or newer.</p>
        </EmptyState>
      </AppShell>
    ),
  },
  {
    id: "main/list-failed",
    group: "Main area",
    title: "Couldn't list planes",
    render: () => (
      <AppShell planes={[]} plane={null}>
        <EmptyState tone="error" title="Couldn't list planes" actions={retry}>
          <p>bp list exited with code 2: config error in ~/.config/bitplane/config.toml line 4</p>
        </EmptyState>
      </AppShell>
    ),
  },
  {
    id: "main/no-planes",
    group: "Main area",
    title: "No planes yet",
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
  },
  {
    id: "main/planes-dir-missing",
    group: "Main area",
    title: "Planes directory not found",
    render: () => (
      <AppShell planes={[]} plane={null}>
        <EmptyState title="Planes directory not found" actions={createButton}>
          <p>
            ~/planes doesn't exist. Create a plane to create it, or set planes_dir in bitplane
            config.
          </p>
        </EmptyState>
      </AppShell>
    ),
  },
  {
    id: "main/select-plane",
    group: "Main area",
    title: "Select a plane",
    render: () => (
      <AppShell plane={null}>
        <EmptyState title="Select a plane">
          <p>Pick a plane in the sidebar, or press ⌘P to switch to one.</p>
        </EmptyState>
      </AppShell>
    ),
  },
  {
    id: "main/creating",
    group: "Main area",
    title: "Creating a plane",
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
  },
  {
    id: "main/create-failed",
    group: "Main area",
    title: "Creating a plane failed",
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
  },
  {
    id: "main/plane-gone",
    group: "Main area",
    title: "Plane is gone",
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
  },
  {
    id: "main/no-sessions",
    group: "Main area",
    title: "No sessions in plane",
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
  },
  ...bannerScreens(),
];

function bannerScreens(): Screen[] {
  const banners: { id: string; title: string; banners: ReactNode; plane?: string }[] = [
    {
      id: "daemon-restarting",
      title: "Daemon restarting",
      banners: (
        <Banner key="b" tone="warning">
          Restarting the session daemon…
        </Banner>
      ),
    },
    {
      id: "daemon-failed",
      title: "Local gateway unreachable",
      banners: (
        <Banner key="b" tone="destructive" actions={[{ label: "Retry", onClick: noop }]}>
          Couldn't reach the local gateway: connection refused (os error 61) Log:
          ~/Library/Logs/bitplane/bpg-server.log
        </Banner>
      ),
    },
    {
      id: "gateway-unreachable",
      title: "Remote gateway unreachable",
      plane: "train-embeddings",
      banners: (
        <Banner key="b" tone="destructive" actions={[{ label: "Retry", onClick: noop }]}>
          Couldn't reach the gateway build: error sending request for url
          (http://build.lan:7420/hello)
        </Banner>
      ),
    },
    {
      id: "daemon-unreachable",
      title: "Session daemon unreachable",
      banners: (
        <Banner key="b" tone="destructive" actions={[{ label: "Retry", onClick: noop }]}>
          Couldn't reach the session daemon: the daemon closed the connection (4004)
        </Banner>
      ),
    },
    {
      id: "daemon-restart-failed",
      title: "Daemon restart failed",
      banners: (
        <Banner key="b" tone="destructive" actions={[{ label: "Retry", onClick: noop }]}>
          Restart failed: the new daemon exited with code 1
        </Banner>
      ),
    },
    {
      id: "module-unavailable",
      title: "Module unavailable",
      banners: (
        <Banner key="b" tone="warning" actions={[{ label: "Restart daemon", onClick: noop }]}>
          <strong>plane</strong> unavailable: bp not found on PATH
        </Banner>
      ),
    },
    {
      id: "module-unavailable-user-run",
      title: "Module unavailable, user-run daemon",
      plane: "train-embeddings",
      banners: (
        <Banner key="b" tone="warning" hint="This daemon is run on the host; restart it there">
          <strong>git</strong> unavailable: git 2.30 is older than 2.38
        </Banner>
      ),
    },
    {
      id: "post-create-failed",
      title: "Post-create script failed",
      banners: (
        <Banner
          key="b"
          tone="warning"
          actions={[{ label: "View log", onClick: noop }]}
          onDismiss={noop}
        >
          Post-create script failed.
        </Banner>
      ),
    },
    {
      id: "hooks-blocked",
      title: "Claude Code's hooks blocked",
      banners: (
        <Banner key="b" tone="destructive">
          Claude Code's hooks are blocked by its settings (<code>disableAllHooks</code> or{" "}
          <code>allowManagedHooksOnly</code>), so this agent's state is polled and may lag a few
          seconds.
        </Banner>
      ),
    },
    {
      id: "agent-turn-failed",
      title: "Agent's last turn failed",
      banners: (
        <Banner key="b" tone="destructive">
          The agent's last turn failed (rate_limit): Usage limit reached; resets at 15:00
        </Banner>
      ),
    },
    {
      id: "plane-root-missing",
      title: "Plane root no longer exists",
      plane: "old-spike",
      banners: (
        <Banner key="b" tone="destructive">
          <strong>old-spike</strong>'s plane root no longer exists. Its sessions keep running; new
          sessions are disabled.
        </Banner>
      ),
    },
    {
      id: "notice",
      title: "Generic notice",
      banners: (
        <Banner key="b" tone="destructive" onDismiss={noop}>
          Couldn't open the file in VS Code: code not found on PATH
        </Banner>
      ),
    },
    {
      id: "stacked",
      title: "Three banners stacked",
      banners: (
        <>
          <Banner tone="warning" actions={[{ label: "Restart daemon", onClick: noop }]}>
            <strong>plane</strong> unavailable: bp not found on PATH
          </Banner>
          <Banner tone="warning" actions={[{ label: "View log", onClick: noop }]} onDismiss={noop}>
            Post-create script failed.
          </Banner>
          <Banner tone="destructive" onDismiss={noop}>
            Couldn't open the file in VS Code: code not found on PATH
          </Banner>
        </>
      ),
    },
  ];
  return banners.map(
    (b): Screen => ({
      id: `banners/${b.id}`,
      group: "Banners",
      title: b.title,
      render: () => (
        <AppShell plane={b.plane ?? PLANE} activeTab="s1" banners={b.banners}>
          <FakeTerminal />
        </AppShell>
      ),
    }),
  );
}

function noop() {}

const PLANE = "bitplane-cc-refactor";
const createButton = <Button variant="primary">Create plane (⌘N)</Button>;
const retry = <Button>Retry</Button>;
