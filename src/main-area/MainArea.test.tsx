import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openFileTab, selectSession, useStore } from "../store/store";
import {
  agent,
  connectedDaemon,
  createInfo,
  LOCAL_ID,
  mockBackend,
  onLocal,
  plane,
  planesModel,
  seed,
  session,
  sessionsById,
} from "../test/fixtures";
import { MainArea } from "./MainArea";

vi.mock("../file-tab/DiffView", () => ({
  default: ({ kind }: { kind: string }) => <div data-testid="diff-view">{kind}</div>,
  highlightCode: async () => null,
}));

vi.mock("../terminal/TerminalStack", () => ({
  TerminalStack: ({ visibleId }: { visibleId: number | null }) => (
    <div data-testid="terminals" data-visible={visibleId ?? "none"} />
  ),
}));

describe("MainArea", () => {
  beforeEach(() => {
    mockBackend({ plane_file_diff: () => ({ kind: "diff", patch: "" }) });
    seed({
      planes: planesModel([plane("a")]),
      sessions: sessionsById(session(1, "a")),
      fileTabs: { a: [{ planeId: "a", path: "src/foo.ts", mode: "worktree", pinned: true }] },
      selectedPlaneId: "a",
      activeTab: { a: "worktree:src/foo.ts" },
    });
  });

  it("shows the active File tab over the terminals, which stay mounted", async () => {
    render(<MainArea />);
    expect(await screen.findByTestId("diff-view")).toBeInTheDocument();
    expect(screen.getByTestId("terminals")).toHaveAttribute("data-visible", "none");
  });

  it("shows the terminal again when a session is selected", async () => {
    render(<MainArea />);
    selectSession("a", 1);
    expect(await screen.findByTestId("terminals")).toHaveAttribute("data-visible", "1");
    expect(screen.queryByTestId("diff-view")).toBeNull();
  });

  it("shows the shown tab's agent errors above the terminal", () => {
    useStore.setState({
      activeTab: { a: 1 },
      agents: {
        x: agent("x", "key-1", {
          polled: true,
          lastError: { error: "rate_limit", message: "Rate limit reached" },
        }),
      },
    });
    render(<MainArea />);
    const alerts = screen.getAllByRole("alert").map((a) => a.textContent);
    expect(alerts).toEqual([
      "Claude Code's hooks are blocked by its settings (disableAllHooks or allowManagedHooksOnly), so this agent's state is polled and may lag a few seconds.",
      "The agent's last turn failed (rate_limit): Rate limit reached",
    ]);

    act(() =>
      useStore.setState({ agents: { x: agent("x", "key-1", { state: { kind: "busy" } }) } }),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the tab bar for a plane with only File tabs", () => {
    useStore.setState({ sessions: {} });
    render(<MainArea />);
    expect(screen.getByRole("tab", { name: "foo.ts (Working Tree)" })).toBeInTheDocument();
    expect(screen.queryByText(/No sessions in/)).toBeNull();
  });

  it("keeps a File tab's Markdown preview across switching tabs", async () => {
    mockBackend({
      plane_file_diff: () => ({ kind: "plain" }),
      plane_read_file: () => ({ kind: "text", contents: "# Hello" }),
    });
    render(<MainArea />);
    act(() => openFileTab("a", "README.md", "file"));
    await screen.findByRole("heading", { name: "Hello" });
    await userEvent.click(screen.getByRole("button", { name: "Source" }));
    expect(screen.getByTestId("diff-view")).toBeInTheDocument();
    act(() => selectSession("a", 1));
    expect(screen.queryByTestId("diff-view")).toBeNull();
    act(() => openFileTab("a", "README.md", "file"));
    expect(await screen.findByTestId("diff-view")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Source" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("session daemon banners", () => {
  it("shows a failed start with its log and retries", async () => {
    const backend = mockBackend();
    seed({
      planes: planesModel([plane("a")]),
      ...onLocal({
        kind: "failed",
        message: "the local gateway didn't answer within 5s",
        log: "/s/gateway.log",
        daemonRestart: false,
        gateway: true,
      }),
    });
    render(<MainArea />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't reach the local gateway: the local gateway didn't answer within 5s Log: /s/gateway.log",
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(backend.called("daemon_retry")).toHaveLength(1);
  });

  it("shows a host the gateway can't bridge to and retries", async () => {
    const backend = mockBackend();
    seed({
      planes: planesModel([plane("a")]),
      ...onLocal({
        kind: "failed",
        message: "no compatible daemon running (found: none)",
        log: null,
        daemonRestart: false,
        gateway: false,
      }),
    });
    render(<MainArea />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't reach the session daemon: no compatible daemon running (found: none)",
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(backend.called("daemon_retry")).toHaveLength(1);
  });

  it("says the daemon is restarting", () => {
    mockBackend();
    seed({ planes: planesModel([plane("a")]), ...onLocal({ kind: "restarting" }) });
    render(<MainArea />);
    expect(screen.getByRole("alert")).toHaveTextContent("Restarting the session daemon…");
  });

  it("shows a failed restart with its log and retries", async () => {
    const backend = mockBackend();
    seed({
      planes: planesModel([plane("a")]),
      ...onLocal({
        kind: "failed",
        message: "did not answer within 5s",
        log: "/s/d.log",
        daemonRestart: true,
        gateway: false,
      }),
    });
    render(<MainArea />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Restart failed: did not answer within 5s Log: /s/d.log",
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(backend.called("daemon_retry")).toHaveLength(1);
  });

  it("offers a daemon restart on an unavailable module, confirmed while sessions run", async () => {
    const backend = mockBackend({ session_busy: () => ({ busy: false, processName: null }) });
    seed({
      planes: planesModel([plane("a")]),
      sessions: sessionsById(session(1, "a")),
      ...onLocal(
        connectedDaemon({
          modules: [{ module: "plane", available: false, reason: "install bitplane-cli" }],
        }),
      ),
    });
    render(<MainArea />);
    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));
    expect(useStore.getState().dialog).toEqual({
      kind: "confirmRestart",
      host: LOCAL_ID,
      sessions: [{ id: 1, busy: null }],
      update: false,
    });
    expect(backend.called("daemon_restart")).toHaveLength(0);
  });

  it("names each unavailable module with the daemon's reason", () => {
    mockBackend();
    seed({
      planes: planesModel([plane("a")]),
      ...onLocal({
        kind: "connected",
        version: "0.1.0",
        instance: "i1",
        restarted: false,
        modules: [
          {
            module: "plane",
            available: false,
            reason: "bp isn't on your PATH; install bitplane-cli",
          },
          { module: "git", available: true, reason: null },
        ],
        settings: { error: null, captureError: null, warnings: 0 },
      }),
    });
    render(<MainArea />);
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent(
      "plane unavailable: bp isn't on your PATH; install bitplane-cli",
    );
  });

  it("shows a running create's phase, log and starter, and cancels its job", async () => {
    const backend = mockBackend();
    seed({
      planes: planesModel([plane("feat", "creating")]),
      creates: {
        feat: createInfo("feat", {
          phase: "addingWorktrees",
          log: "fetching api",
          startedBy: "other-client 2.0.0",
        }),
      },
      selectedPlaneId: "feat",
    });
    render(<MainArea />);
    expect(screen.getByRole("log")).toHaveTextContent("fetching api");
    expect(screen.getByText("Adding worktrees")).toHaveAttribute("aria-current", "step");
    expect(screen.getByText("Started by other-client 2.0.0")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(backend.called("plane_create_cancel")[0]?.args).toEqual({ job: "job-feat" });
  });

  it("explains a create the daemon restarted under, and dismisses it", async () => {
    const backend = mockBackend();
    seed({
      planes: planesModel([]),
      creates: {
        feat: createInfo("feat", { status: { kind: "failed", reason: "daemon restarted" } }),
      },
      selectedPlaneId: "feat",
    });
    render(<MainArea />);
    expect(screen.getByText(/daemon restarted/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(backend.called("plane_create_dismiss")[0]?.args).toEqual({ job: "job-feat" });
  });
});
