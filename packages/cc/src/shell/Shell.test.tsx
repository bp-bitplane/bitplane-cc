import { fireEvent, render, screen, within } from "@testing-library/react";
import { createJob } from "../test/daemonData";
import type { MainView } from "./mainView";
import { Shell } from "./Shell";

const url = "ws://127.0.0.1:7422";
const selectPlane = { screen: "selectPlane" } as const;

it("shows the gateway it is connecting to", () => {
  render(
    <Shell gateway={{ kind: "connecting" }} gatewayUrl={url} main={{ screen: "connecting" }} />,
  );

  expect(screen.getByRole("status")).toHaveTextContent("Connecting to the gateway");
  expect(screen.getByText(url)).toBeInTheDocument();
});

it("shows why the gateway can't be reached", () => {
  render(
    <Shell
      gateway={{ kind: "failed", message: "ConnectionLost" }}
      gatewayUrl={url}
      main={{ screen: "gatewayFailed", message: "ConnectionLost" }}
    />,
  );

  expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the gateway");
  expect(screen.getByText("ConnectionLost")).toBeInTheDocument();
});

it("lists the gateway's hosts in the Sidebar", () => {
  render(
    <Shell
      gateway={{
        kind: "connected",
        hosts: [
          { id: "local", icon: "laptop", state: "ready" },
          {
            id: "lab",
            icon: "server",
            state: "error",
            error: { phase: "ssh", message: "timed out" },
          },
        ],
      }}
      gatewayUrl={url}
      main={selectPlane}
    />,
  );

  const planes = screen.getByRole("navigation", { name: "Planes" });
  expect(planes).toHaveTextContent("local");
  expect(screen.getByRole("region", { name: "lab" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "lab unreachable" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Select a plane" })).toBeInTheDocument();
});

it("collapses a host section on click", () => {
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [{ id: "local", icon: "laptop", state: "ready" }] }}
      gatewayUrl={url}
      main={selectPlane}
    />,
  );

  const header = screen.getByRole("button", { expanded: true });
  fireEvent.click(header);
  expect(header).toHaveAttribute("aria-expanded", "false");
});

const local = { id: "local", icon: "laptop", state: "ready" as const };
const feat = {
  id: "feat",
  root: "/planes/feat",
  plane: "feat",
  kind: "ready" as const,
  findings: [],
  tabs: [{ id: "s1", label: "vim", kind: null }],
};
const daemons = new Map([
  [
    "local",
    { planes: [feat], kinds: [{ kind: "claude", available: true, error: null }], agents: [] },
  ],
]);

it("lists a host's planes with their sessions", () => {
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [local] }}
      daemons={daemons}
      gatewayUrl={url}
      main={selectPlane}
    />,
  );

  const region = screen.getByRole("region", { name: "local" });
  expect(region).toHaveTextContent("feat");
  fireEvent.click(screen.getByRole("button", { name: "Expand feat" }));
  expect(region).toHaveTextContent("vim");
});

it("selects a plane from the Sidebar", () => {
  const onSelect = vi.fn();
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [local] }}
      daemons={daemons}
      gatewayUrl={url}
      main={selectPlane}
      onSelect={onSelect}
    />,
  );

  fireEvent.click(screen.getByText("feat"));
  expect(onSelect).toHaveBeenCalledWith(selected);
});

it("starts a session in the selected plane from the Launcher", async () => {
  const onStart = vi.fn();
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [local] }}
      daemons={daemons}
      gatewayUrl={url}
      main={{ screen: "noSessions", ...selected }}
      selected={selected}
      onStart={onStart}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "New session" }));
  fireEvent.click(await screen.findByRole("option", { name: /Claude/ }));

  expect(onStart).toHaveBeenCalledWith(
    "local",
    feat,
    expect.objectContaining({ agent: { kind: "claude", resume: null, cwd: null } }),
  );
});

const selected = { hostId: "local", planeId: "feat" };

const job = createJob("j1", "feat");
const create = { job, phase: 1, log: "Fetching @bp/cc", startedBy: "cc 0.1.0" };
const envelope = {
  error: "fetch_failed",
  message: "Fetching @bp/bitplane-cc failed",
  problems: [{ subject: "@bp/bitplane-cc", message: "Permission denied (publickey)" }],
  remedy: "Check your SSH key, then try again.",
};

it.each<[string, MainView, string]>([
  [
    "bp unavailable",
    { screen: "bpUnavailable", reason: "bp not found on PATH" },
    "bp isn't available",
  ],
  [
    "git missing",
    { screen: "gitMissing", hostId: "local", message: "git 2.30.1" },
    "git is missing or too old",
  ],
  [
    "list failed",
    { screen: "listFailed", hostId: "local", message: "exit 2" },
    "Couldn't list planes",
  ],
  ["no planes", { screen: "noPlanes", planesDir: "/planes" }, "No planes yet"],
  [
    "planes dir missing",
    { screen: "planesDirMissing", planesDir: "/planes" },
    "Planes directory not found",
  ],
  ["select plane", selectPlane, "Select a plane"],
  ["loading", { screen: "loading", ...selected }, "Loading feat…"],
  [
    "creating",
    { screen: "creating", ...selected, ...create, envelope: undefined },
    "Creating feat…",
  ],
  [
    "create failed",
    {
      screen: "createFailed",
      ...selected,
      ...create,
      job: { ...job, status: { state: "nothingCreated" } },
      envelope,
    },
    "feat wasn't created",
  ],
  ["gone", { screen: "gone", ...selected }, "feat is gone"],
  ["no sessions", { screen: "noSessions", ...selected }, "No sessions in feat"],
])("shows %s in the main area", (_, main, title) => {
  render(<Shell gateway={{ kind: "connected", hosts: [local] }} gatewayUrl={url} main={main} />);

  expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
});

it("retries listing the planes", () => {
  const onRetry = vi.fn();
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [local] }}
      gatewayUrl={url}
      main={{ screen: "listFailed", hostId: "local", message: "bp list exited with code 2" }}
      actions={{ onRetry }}
    />,
  );

  expect(screen.getByRole("alert")).toHaveTextContent("bp list exited with code 2");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(onRetry).toHaveBeenCalledWith("local");
});

it("follows a create's phases and log, and cancels it", () => {
  const onCancelJob = vi.fn();
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [local] }}
      gatewayUrl={url}
      main={{ screen: "creating", ...selected, ...create, envelope: undefined }}
      actions={{ onCancelJob }}
    />,
  );

  expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent("Adding worktrees");
  expect(screen.getByRole("log")).toHaveTextContent("Fetching @bp/cc");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancelJob).toHaveBeenCalledWith("local", "j1");
});

it("shows why a create failed, and dismisses it", () => {
  const onDismissJob = vi.fn();
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [local] }}
      gatewayUrl={url}
      main={{
        screen: "createFailed",
        ...selected,
        ...create,
        job: { ...job, status: { state: "nothingCreated" } },
        envelope,
      }}
      actions={{ onDismissJob }}
    />,
  );

  const failure = screen.getByRole("alert");
  expect(failure).toHaveTextContent("Fetching @bp/bitplane-cc failed");
  expect(failure).toHaveTextContent("@bp/bitplane-cc: Permission denied (publickey)");
  expect(failure).toHaveTextContent("Check your SSH key");
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(onDismissJob).toHaveBeenCalledWith("local", "j1");
});

it("stacks the banners, each with its actions", () => {
  const actions = { onRestartHost: vi.fn(), onDismissJob: vi.fn(), onDismissNotice: vi.fn() };
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [local] }}
      gatewayUrl={url}
      main={{ screen: "tabs", ...selected }}
      banners={[
        { kind: "gatewayUnreachable", message: "the connection closed" },
        { kind: "daemonRestarting", hostId: "local" },
        { kind: "daemonUnreachable", hostId: "local", message: "closed (4004)" },
        {
          kind: "moduleUnavailable",
          hostId: "local",
          module: "plane",
          reason: "no bp",
          restartable: true,
        },
        {
          kind: "moduleUnavailable",
          hostId: "local",
          module: "git",
          reason: "too old",
          restartable: false,
        },
        { kind: "planeRootMissing", ...selected },
        { kind: "postCreateFailed", job: "j1", ...selected },
        { kind: "hooksBlocked" },
        { kind: "notice", message: "Couldn't start the session" },
      ]}
      actions={actions}
    />,
  );

  const banners = screen.getAllByRole("alert");
  const banner = (index: number) => within(banners[index] as HTMLElement);
  expect(banners.map((b) => b.textContent)).toEqual([
    `Couldn't reach the gateway ${url}: the connection closed`,
    "Restarting the session daemon…",
    "Couldn't reach the session daemon: closed (4004)",
    "plane unavailable: no bpRestart daemon",
    "git unavailable: too oldThis daemon is run on the host; restart it there",
    "feat's plane root no longer exists. Its sessions keep running; new sessions are disabled.",
    "Post-create script failed.",
    expect.stringContaining("hooks are blocked"),
    "Couldn't start the session",
  ]);
  fireEvent.click(banner(3).getByRole("button", { name: "Restart daemon" }));
  expect(actions.onRestartHost).toHaveBeenCalledWith("local");
  fireEvent.click(banner(6).getByRole("button", { name: "Dismiss" }));
  expect(actions.onDismissJob).toHaveBeenCalledWith("local", "j1");
  fireEvent.click(banner(8).getByRole("button", { name: "Dismiss" }));
  expect(actions.onDismissNotice).toHaveBeenCalled();
});
