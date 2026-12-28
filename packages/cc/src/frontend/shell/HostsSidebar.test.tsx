import type { GatewayHost, Session } from "@bitplane/protocol/schema";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { AsyncResult } from "effect/reactivity";
import type { DaemonStateData } from "../../backend/state/DaemonState";
import { daemonData, host, listed, row, session } from "../../test/daemonData";
import type { SelectedPlane } from "../state/UiState";
import { daemonView } from "./daemonView";
import type { MainView } from "./mainView";
import { Shell } from "./Shell";
import { hostsView, recentView } from "./sidebarView";

const url = "ws://127.0.0.1:7422";
const now = new Date(2026, 11, 25, 15).getTime();
const failing = { state: "error", phase: "ssh", message: "connection refused" } as const;

const at = (s: Session, lastActiveAt: number) => ({ ...s, lastActiveAt });
const DATA: Record<string, DaemonStateData> = {
  local: daemonData({
    planes: listed([row("feat"), row("fix")]),
    sessions: [
      { ...at(session("s1", 1, "feat"), now - 120_000), name: "tests" },
      { ...session("s2", 2, "feat"), foreground: "vim" },
    ],
  }),
  build: daemonData({
    planes: listed([row("train")]),
    sessions: [{ ...at(session("s3", 3, "train"), now - 30_000), name: "train" }],
  }),
  "gpu-1": daemonData({ planes: listed([row("bench")]) }),
};

function renderShell({
  list = [host("local"), host("build"), host("gpu-1")],
  error,
  data = DATA,
  filter = null,
  sidebarView = "planes",
  selected = null,
  activeTab = {},
  main = { screen: "selectPlane" },
  gatewayName,
}: {
  list?: GatewayHost[];
  error?: string;
  data?: Record<string, DaemonStateData | undefined>;
  filter?: string | null;
  sidebarView?: "planes" | "recent";
  selected?: SelectedPlane | null;
  activeTab?: Record<string, Record<string, string>>;
  main?: MainView;
  gatewayName?: string;
} = {}) {
  const daemons = new Map(list.map((h) => [h.id, data[h.id]]));
  const hosts = hostsView({ gateway: { hosts: list, error, hello: undefined }, daemons, filter });
  const views = new Map(
    list.map((h) => [h.id, daemonView(AsyncResult.success(data[h.id]))] as const),
  );
  const actions = {
    onViewChange: vi.fn(),
    onHostFilter: vi.fn(),
    onSelect: vi.fn(),
    onSelectSession: vi.fn(),
    onRestartHost: vi.fn(),
    onRetry: vi.fn(),
    onDuplicate: vi.fn(),
    onSettings: vi.fn(),
  };
  render(
    <Shell
      hosts={hosts}
      daemons={views}
      recent={recentView({ hosts: hosts.shown.map((h) => h.id), daemons: views, now })}
      sidebarView={sidebarView}
      gatewayUrl={url}
      gatewayName={gatewayName}
      main={main}
      selected={selected}
      activeTab={activeTab}
      actions={actions}
    />,
  );
  return actions;
}

const planes = () => screen.getByRole("navigation", { name: "Planes" });

it("opens Settings from its gear", () => {
  const actions = renderShell();

  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  expect(actions.onSettings).toHaveBeenCalled();
});

it("heads each host's planes with its name, state and plane count (All hosts)", () => {
  renderShell();

  const sections = within(planes()).getAllByRole("region");
  expect(sections.map((s) => s.getAttribute("aria-label"))).toEqual(["local", "build", "gpu-1"]);
  const local = screen.getByRole("region", { name: "local" });
  expect(within(local).getByRole("button", { expanded: true })).toHaveTextContent("local2");
  expect(within(local).getByRole("img", { name: "ready" })).toBeInTheDocument();
  expect(local).toHaveTextContent("feat");
  expect(local).toHaveTextContent("fix");
  expect(screen.getByRole("region", { name: "build" })).toHaveTextContent("train");
});

it("collapses a host section on click, and all of them at once", () => {
  renderShell();

  const header = within(screen.getByRole("region", { name: "local" })).getByRole("button", {
    expanded: true,
  });
  fireEvent.click(header);
  expect(header).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByRole("region", { name: "local" })).not.toHaveTextContent("feat");

  fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
  expect(planes()).not.toHaveTextContent("train");
  fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
  expect(planes()).toHaveTextContent("train");
  expect(planes()).toHaveTextContent("tests");
});

it("selects a plane, and a session in it", () => {
  const actions = renderShell();

  fireEvent.click(screen.getByText("train"));
  expect(actions.onSelect).toHaveBeenCalledWith({ hostId: "build", planeId: "train" });

  fireEvent.click(screen.getByRole("button", { name: "Expand feat" }));
  fireEvent.click(screen.getByRole("button", { name: "vim" }));
  expect(actions.onSelectSession).toHaveBeenCalledWith({ hostId: "local", planeId: "feat" }, "s2");
});

it("lists every host in the host filter, and filters to one (Host filter open)", async () => {
  const actions = renderShell({ list: [host("local"), host("build"), host("gpu-1", failing)] });

  fireEvent.click(screen.getByRole("combobox", { name: "Filter by host" }));
  const menu = await screen.findByRole("listbox", { name: "Hosts" });
  expect(within(menu).getByRole("option", { name: "All hosts" })).toBeInTheDocument();
  expect(within(menu).getByRole("option", { name: /^local/ })).toHaveTextContent("local2");
  expect(within(menu).getByRole("option", { name: /^gpu-1/ })).toHaveTextContent("unreachable");

  press(within(menu).getByRole("option", { name: /^build/ }));
  expect(actions.onHostFilter).toHaveBeenCalledWith("build");
});

it("names the gateway in the host filter and host titles by the name cc's settings give it", async () => {
  renderShell({ gatewayName: "Lab", sidebarView: "recent", activeTab: { local: { feat: "s2" } } });

  const recent = screen.getByRole("navigation", { name: "Recent sessions" });
  expect(within(recent).getAllByRole("img", { name: "local · via Lab" }).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("combobox", { name: "Filter by host" }));
  expect(await screen.findByRole("listbox", { name: "Hosts" })).toHaveTextContent(/^All hostsLab/);
});

it("shows only the filtered host's planes, without its header (Filtered to one host, remote plane)", () => {
  const actions = renderShell({ filter: "build" });

  expect(within(planes()).queryByRole("region")).not.toBeInTheDocument();
  expect(planes()).toHaveTextContent("train");
  expect(planes()).not.toHaveTextContent("feat");

  fireEvent.click(screen.getByRole("button", { name: "Show all hosts, not only build" }));
  expect(actions.onHostFilter).toHaveBeenCalledWith(null);
});

it("lists the sessions by their last reply, with their host's chip (Recent sessions)", () => {
  const actions = renderShell({
    sidebarView: "recent",
    selected: { hostId: "local", planeId: "feat" },
    activeTab: { local: { feat: "s2" } },
  });

  const recent = screen.getByRole("navigation", { name: "Recent sessions" });
  expect(
    within(recent)
      .getAllByRole("heading")
      .map((h) => h.textContent),
  ).toEqual(["This hour", "No reply yet"]);
  const rows = within(recent)
    .getAllByRole("button")
    .map((b) => b.textContent);
  expect(rows).toEqual(["traintrain", "feattests", "featvim"]);
  expect(
    within(recent).getByRole("img", { name: "build · via 127.0.0.1:7422" }),
  ).toBeInTheDocument();
  expect(within(recent).getByRole("button", { current: true })).toHaveTextContent("vim");
  expect(screen.queryByRole("button", { name: "Collapse all" })).not.toBeInTheDocument();

  fireEvent.click(within(recent).getByRole("button", { name: "tests" }));
  expect(actions.onSelectSession).toHaveBeenCalledWith({ hostId: "local", planeId: "feat" }, "s1");
  fireEvent.click(screen.getByRole("tab", { name: "Planes" }));
  expect(actions.onViewChange).toHaveBeenCalledWith("planes");
});

it("lists a single host's planes flat, without a host section (Single host)", () => {
  renderShell({ list: [host("local")] });

  expect(within(planes()).queryAllByRole("region")).toEqual([]);
  expect(planes()).toHaveTextContent("feat");
  expect(planes()).toHaveTextContent("fix");
});

it("lists one host's sessions without chips", () => {
  renderShell({ sidebarView: "recent", filter: "build" });

  const recent = screen.getByRole("navigation", { name: "Recent sessions" });
  expect(recent).toHaveTextContent("train");
  expect(recent).not.toHaveTextContent("tests");
  expect(within(recent).queryByRole("img", { name: /via/ })).not.toBeInTheDocument();
});

it("restarts a failing gateway-run host from its header, not a user-run one (Failing host and unreachable gateway)", () => {
  const actions = renderShell({
    list: [host("local"), host("gpu-1", failing), host("lab", failing, { run: "user" })],
  });

  fireEvent.click(screen.getByRole("button", { name: "Retry gpu-1" }));
  expect(actions.onRestartHost).toHaveBeenCalledWith("gpu-1");
  const lab = screen.getByRole("region", { name: "lab" });
  expect(within(lab).getByRole("img", { name: "lab unreachable" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry lab" })).not.toBeInTheDocument();
});

it("marks the filter's button for a failure no header shows", () => {
  const actions = renderShell({
    list: [host("local"), host("gpu-1", failing)],
    sidebarView: "recent",
  });

  fireEvent.click(screen.getByRole("button", { name: "Retry gpu-1" }));
  expect(actions.onRestartHost).toHaveBeenCalledWith("gpu-1");
});

it("greys every host's planes while the gateway is unreachable (Failing host and unreachable gateway)", () => {
  renderShell({ error: "the connection closed" });

  for (const id of ["local", "build", "gpu-1"])
    expect(screen.getByRole("img", { name: `${id} unreachable` })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Retry/ })).not.toBeInTheDocument();
});

it("covers a session while cc reconnects to its host (Session reconnecting)", () => {
  renderShell({
    data: { ...DATA, build: { ...(DATA.build as DaemonStateData), hello: undefined } },
    selected: { hostId: "build", planeId: "train" },
    main: { screen: "tabs", hostId: "build", planeId: "train" },
  });

  expect(screen.getByRole("status")).toHaveTextContent("Reconnecting to build…");
  const build = screen.getByRole("region", { name: "build" });
  expect(within(build).getByRole("img", { name: "connecting" })).toBeInTheDocument();
});

it("covers a session while its daemon restarts (Session while its daemon restarts)", () => {
  renderShell({
    list: [host("local", { state: "restarting" }), host("build"), host("gpu-1")],
    selected: { hostId: "local", planeId: "feat" },
    main: { screen: "tabs", hostId: "local", planeId: "feat" },
  });

  expect(screen.getByRole("status")).toHaveTextContent("Restarting daemon…");
  const local = screen.getByRole("region", { name: "local" });
  expect(within(local).getByRole("img", { name: "restarting" })).toBeInTheDocument();
});

it("refreshes the planes of the hosts shown", () => {
  const actions = renderShell({ filter: "build" });

  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  expect(actions.onRetry.mock.calls).toEqual([["build"]]);
});

// Base UI's Select picks an option on a whole press, not on a click alone.
function press(element: HTMLElement) {
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
  fireEvent.pointerUp(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
}

it("duplicates a plane from its row's context menu", async () => {
  const actions = renderShell();

  const local = screen.getByRole("region", { name: "local" });
  fireEvent.contextMenu(within(local).getByText("fix"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate plane…" }));
  expect(actions.onDuplicate).toHaveBeenCalledWith({ hostId: "local", planeId: "fix" });
});
