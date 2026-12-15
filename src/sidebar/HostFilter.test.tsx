import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GatewayView, HostKey, PlanesModel } from "../ipc";
import { hostId, planeKey } from "../store/hosts";
import { applyPlanes, mergePlanes, useStore } from "../store/store";
import {
  connectedDaemon,
  gateway,
  LOCAL,
  LOCAL_ID,
  mockBackend,
  ownGateway,
  plane,
  planesModel,
  seed,
} from "../test/fixtures";
import { Sidebar } from "./Sidebar";

vi.mock("@tauri-apps/api/menu", () => ({
  MenuItem: { new: async () => ({}) },
  Menu: { new: async () => ({ popup: vi.fn() }) },
}));

const SERVER = "http://server:7420";
const BOX: HostKey = { gateway: SERVER, host: "box" };
const BOX_ID = hostId(BOX);
const LAB = "http://lab:7420";

function hostPlanes(host: HostKey, ids: string[]): PlanesModel {
  return planesModel(
    ids.map((id) => ({ ...plane(planeKey(host, id)), name: id, host })),
    { host },
  );
}

/** cc's own gateway with `local`, a server gateway with user-run `box`, and an unreachable `lab`. */
function seedHosts(overrides: { box?: GatewayView["hosts"][number]["status"] } = {}) {
  const gateways = [
    ownGateway("studio"),
    gateway(SERVER, "server", [
      {
        key: BOX,
        run: "user",
        transport: "system",
        status: overrides.box ?? { state: "ready" },
      },
    ]),
    gateway(LAB, "lab", [], {
      status: { kind: "failed", message: "connection refused", log: null },
    }),
  ];
  const hosts = {
    [LOCAL_ID]: hostPlanes(LOCAL, ["web", "shared"]),
    [BOX_ID]: hostPlanes(BOX, ["shared"]),
  };
  const daemons = {
    [LOCAL_ID]: connectedDaemon(),
    [BOX_ID]: overrides.box
      ? {
          kind: "failed" as const,
          message: "gone",
          log: null,
          daemonRestart: false,
          gateway: false,
        }
      : connectedDaemon(),
  };
  seed({
    gateways,
    hostPlanes: hosts,
    daemons,
    planes: mergePlanes({ gateways, hostPlanes: hosts, daemons }),
  });
}

const planeRows = () =>
  within(screen.getByRole("navigation", { name: "Planes" }))
    .getAllByRole("button", { current: undefined })
    .filter((button) => button.getAttribute("title")?.includes(" · via "))
    .filter((button) => button.getAttribute("aria-expanded") === null);

const section = (name: string) => screen.getByRole("region", { name });

describe("the plane list across hosts", () => {
  it("groups planes under a header per host, each sorted by plane id", () => {
    mockBackend();
    seedHosts();
    render(<Sidebar />);
    expect(
      within(section("studio"))
        .getAllByText(/^(shared|web)$/)
        .map((e) => e.textContent),
    ).toEqual(["shared", "web"]);
    expect(within(section("box")).getByText("shared")).toBeInTheDocument();
  });

  it("heads each host with its chip, name and plane count, and collapses it on click", async () => {
    mockBackend();
    seedHosts();
    render(<Sidebar />);
    const header = within(section("studio")).getByRole("button", { expanded: true });
    expect(header).toHaveAttribute("title", "studio · via studio");
    expect(header).toHaveTextContent("studio2");
    expect(within(header).getAllByRole("img")[0]).toBeInTheDocument();
    await userEvent.click(header);
    expect(useStore.getState().hostCollapsed[LOCAL_ID]).toBe(true);
    expect(within(section("studio")).queryByText("web")).toBeNull();
  });

  it("keeps a host's planes greyed as stale while it isn't ready, and opens none of their sessions", async () => {
    const backend = mockBackend();
    seedHosts({ box: { state: "error", phase: "ssh", message: "Connection refused" } });
    render(<Sidebar />);
    const stale = planeRows().find((row) => row.getAttribute("title") === "box · via server");
    expect(stale).toHaveTextContent("stale");
    await userEvent.click(stale as HTMLElement);
    expect(useStore.getState().selectedPlaneId).toBe(planeKey(BOX, "shared"));
    expect(useStore.getState().dialog).toBeNull();
    expect(backend.called("session_open")).toHaveLength(0);
  });

  it("drops a host its gateway no longer lists", () => {
    mockBackend();
    seedHosts();
    act(() => applyPlanes(hostPlanes({ gateway: SERVER, host: "removed" }, ["ghost"])));
    render(<Sidebar />);
    expect(screen.queryByText("ghost")).toBeNull();
  });
});

describe("the host filter", () => {
  const button = () => screen.getByRole("combobox", { name: "Filter by host" });

  it("lists hosts by gateway with their plane count or status, an unreachable gateway as one disabled row", async () => {
    mockBackend();
    seedHosts();
    render(<Sidebar />);
    await userEvent.click(button());
    const menu = await screen.findByRole("listbox", { name: "Hosts" });
    expect(within(menu).getByRole("option", { name: /studio/ })).toHaveTextContent("studio2");
    expect(within(menu).getByRole("option", { name: /box/ })).toHaveTextContent("box1");
    expect(within(menu).getByText("gateway unreachable").parentElement).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(menu).toHaveTextContent(LAB);
  });

  it("marks a gateway-run host whose daemon is behind, quietly; a user-run one never", async () => {
    mockBackend();
    seedHosts();
    const state = useStore.getState();
    const [own, server, lab] = state.gateways;
    if (own?.status.kind === "connected") own.status.daemonVersion = "0.2.0";
    if (server?.status.kind === "connected") server.status.daemonVersion = "0.2.0";
    useStore.setState({ gateways: [own, server, lab].filter((g) => g !== undefined) });
    render(<Sidebar />);
    await userEvent.click(button());
    const menu = await screen.findByRole("listbox", { name: "Hosts" });
    const studio = within(menu).getByRole("option", { name: /studio/ });
    expect(within(studio).getByRole("img", { name: "behind" })).toHaveAttribute(
      "title",
      "Update available: 0.2.0",
    );
    const box = within(menu).getByRole("option", { name: /box/ });
    expect(within(box).queryByRole("img", { name: "behind" })).toBeNull();
  });

  it("narrows the list to the chosen host, whose chip clears it", async () => {
    mockBackend();
    seedHosts();
    render(<Sidebar />);
    await userEvent.click(button());
    await userEvent.click(await screen.findByRole("option", { name: /box/ }));
    expect(planeRows().map((row) => row.textContent)).toEqual(["shared"]);
    expect(screen.queryByRole("region")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all hosts, not only box" }));
    expect(useStore.getState().hostFilter).toBeNull();
  });
});

describe("error marks", () => {
  it("sit in a failing host's header and, for a gateway with no hosts, on the filter; both retry", async () => {
    const backend = mockBackend();
    seedHosts({ box: { state: "error", phase: "ssh", message: "Permission denied (publickey)." } });
    render(<Sidebar />);

    const box = within(section("box")).getByRole("button", { name: "Retry box" });
    expect(box.getAttribute("title")).toContain("ssh: Permission denied (publickey).");
    await userEvent.click(box);
    expect(backend.called("daemon_retry")[0]?.args).toEqual({ host: BOX });
    expect(useStore.getState().hostCollapsed[BOX_ID]).toBeUndefined();

    const lab = screen.getByRole("button", { name: "Retry lab" });
    expect(lab.getAttribute("title")).toContain("gateway: connection refused");
    await userEvent.click(lab);
    expect(backend.called("gateway_retry")[0]?.args).toEqual({ url: LAB });
  });

  it("move to the filter on the Recent tab, and leave with the host when it is filtered out", () => {
    mockBackend();
    seedHosts({ box: { state: "error", phase: "ssh", message: "Connection refused" } });
    act(() => useStore.setState({ sidebarView: "recent", hostFilter: BOX_ID }));
    render(<Sidebar />);
    expect(screen.getByRole("button", { name: "Retry box" })).toBeInTheDocument();
    act(() => useStore.setState({ hostFilter: LOCAL_ID }));
    expect(screen.queryByRole("button", { name: /^Retry/ })).toBeNull();
  });
});
