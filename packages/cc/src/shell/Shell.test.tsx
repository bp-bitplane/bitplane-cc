import { fireEvent, render, screen, within } from "@testing-library/react";
import { createJob, daemonData, host } from "../test/daemonData";
import type { MainView } from "./mainView";
import { Shell } from "./Shell";
import { hostsView } from "./sidebarView";

const url = "ws://127.0.0.1:7422";
const selectPlane = { screen: "selectPlane" } as const;

it("shows the gateway it is connecting to", () => {
  render(<Shell gatewayUrl={url} main={{ screen: "connecting" }} />);

  expect(screen.getByRole("status")).toHaveTextContent("Connecting to the gateway");
  expect(screen.getByText(url)).toBeInTheDocument();
});

it("shows why the gateway can't be reached", () => {
  render(<Shell gatewayUrl={url} main={{ screen: "gatewayFailed", message: "ConnectionLost" }} />);

  expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the gateway");
  expect(screen.getByText("ConnectionLost")).toBeInTheDocument();
});

const hosts = hostsView({
  gateway: { hosts: [host("local")], error: undefined, hello: undefined },
  daemons: new Map([["local", daemonData()]]),
  filter: null,
});
const feat = {
  id: "feat",
  root: "/planes/feat",
  plane: "feat",
  kind: "ready" as const,
  findings: [],
  members: [],
  tabs: [
    { id: "s1", label: "vim", name: null, program: "vim", kind: null, seq: 1, lastActiveAt: 0 },
  ],
};
const daemons = new Map([
  [
    "local",
    { planes: [feat], kinds: [{ kind: "claude", available: true, error: null }], agents: [] },
  ],
]);

it("lists a host's planes with their sessions", () => {
  render(<Shell hosts={hosts} daemons={daemons} gatewayUrl={url} main={selectPlane} />);

  const region = screen.getByRole("navigation", { name: "Planes" });
  expect(region).toHaveTextContent("feat");
  fireEvent.click(screen.getByRole("button", { name: "Expand feat" }));
  expect(region).toHaveTextContent("vim");
});

it("selects a plane from the Sidebar", () => {
  const onSelect = vi.fn();
  render(
    <Shell
      hosts={hosts}
      daemons={daemons}
      gatewayUrl={url}
      main={selectPlane}
      actions={{ onSelect }}
    />,
  );

  fireEvent.click(screen.getByText("feat"));
  expect(onSelect).toHaveBeenCalledWith(selected);
});

it("asks for a new session in a plane without one", () => {
  const onNewSession = vi.fn();
  render(
    <Shell
      hosts={hosts}
      daemons={daemons}
      gatewayUrl={url}
      main={{ screen: "noSessions", ...selected }}
      selected={selected}
      platform="mac"
      actions={{ onNewSession }}
    />,
  );

  expect(screen.getByText("Press ⌘T to start a terminal or an agent in the plane.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "New session" }));
  expect(onNewSession).toHaveBeenCalled();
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
  render(<Shell hosts={hosts} gatewayUrl={url} main={main} />);

  expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
});

it("retries listing the planes", () => {
  const onRetry = vi.fn();
  render(
    <Shell
      hosts={hosts}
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
      hosts={hosts}
      gatewayUrl={url}
      main={{ screen: "creating", ...selected, ...create, envelope: undefined }}
      actions={{ onCancelJob }}
    />,
  );

  expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent("Adding members");
  expect(screen.getByRole("log")).toHaveTextContent("Fetching @bp/cc");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancelJob).toHaveBeenCalledWith("local", "j1");
});

it("shows why a create failed, and dismisses it", () => {
  const onDismissJob = vi.fn();
  render(
    <Shell
      hosts={hosts}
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

it("offers Retry now on the unreachable banners, and Retry on a failed restart cc can retry", () => {
  const actions = { onRetryGateway: vi.fn(), onRetryDaemon: vi.fn(), onRestartHost: vi.fn() };
  render(
    <Shell
      hosts={hosts}
      gatewayUrl={url}
      main={{ screen: "tabs", ...selected }}
      banners={[
        { kind: "gatewayUnreachable", message: "the connection closed" },
        { kind: "daemonUnreachable", hostId: "local", message: "closed (4004)" },
        { kind: "daemonRestartFailed", hostId: "local", message: "exit 1", restartable: true },
        { kind: "daemonRestartFailed", hostId: "box", message: "exit 1", restartable: false },
      ]}
      actions={actions}
    />,
  );

  const [gateway, daemon, restart, userRun] = screen
    .getAllByRole("alert")
    .map((b) => within(b as HTMLElement));
  fireEvent.click(gateway?.getByRole("button", { name: "Retry now" }) as HTMLElement);
  expect(actions.onRetryGateway).toHaveBeenCalled();
  fireEvent.click(daemon?.getByRole("button", { name: "Retry now" }) as HTMLElement);
  expect(actions.onRetryDaemon).toHaveBeenCalledWith("local");
  fireEvent.click(restart?.getByRole("button", { name: "Retry" }) as HTMLElement);
  expect(actions.onRestartHost).toHaveBeenCalledWith("local");
  expect(userRun?.queryByRole("button")).not.toBeInTheDocument();
});

it("stacks the banners, each with its actions", () => {
  const actions = { onRestartHost: vi.fn(), onDismissJob: vi.fn(), onDismissNotice: vi.fn() };
  render(
    <Shell
      hosts={hosts}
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

describe("tool panel", () => {
  const view = { screen: "empty", planeId: null, target: null } as const;
  const tools = (open: boolean) => ({
    open,
    tool: "sourceControl" as const,
    width: 320,
    view,
    data: undefined,
    activeFileTab: undefined,
  });

  it("shows the open tool beside the main area", () => {
    render(<Shell gatewayUrl={url} main={selectPlane} tools={tools(true)} />);

    expect(screen.getByRole("complementary", { name: "Source control" })).toHaveTextContent(
      "No plane",
    );
    expect(screen.getByRole("button", { name: "Source control" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("keeps the tool bar while the panel is closed, and picks tools from it", () => {
    const onPickTool = vi.fn();
    render(
      <Shell gatewayUrl={url} main={selectPlane} tools={tools(false)} actions={{ onPickTool }} />,
    );

    expect(screen.queryByRole("complementary", { name: "Source control" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Files" }));
    expect(onPickTool).toHaveBeenCalledWith("files");
  });
});
