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
    .filter((button) => button.getAttribute("title")?.includes(" · via "));

describe("the plane list across hosts", () => {
  it("is one list sorted by plane id; the same id on two hosts is two rows", () => {
    mockBackend();
    seedHosts();
    render(<Sidebar />);
    expect(planeRows().map((row) => [row.textContent, row.getAttribute("title")])).toEqual([
      ["shared", "studio · via studio"],
      ["shared", "box · via server"],
      ["web", "studio · via studio"],
    ]);
  });

  it("marks each row with its host's colour", () => {
    mockBackend();
    seedHosts();
    const { container } = render(<Sidebar />);
    const marks = [...container.querySelectorAll("nav [class*=hostMark]")] as HTMLElement[];
    expect(marks.map((mark) => mark.style.background)).toEqual([
      "rgb(76, 184, 180)",
      "rgb(233, 166, 255)",
      "rgb(76, 184, 180)",
    ]);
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
  it("shows All hosts with an overall dot and how many are unreachable", () => {
    mockBackend();
    seedHosts({
      box: { state: "error", phase: "bridge", message: "no compatible daemon running" },
    });
    render(<Sidebar />);
    const button = screen.getByRole("combobox", { name: "Host filter" });
    expect(button).toHaveTextContent("All hosts2 unreachable");
    expect(within(button).getByRole("img", { name: "error" })).toBeInTheDocument();
  });

  it("lists hosts by gateway with their plane count or status, an unreachable gateway as one disabled row", async () => {
    mockBackend();
    seedHosts();
    render(<Sidebar />);
    await userEvent.click(screen.getByRole("combobox", { name: "Host filter" }));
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
    await userEvent.click(screen.getByRole("combobox", { name: "Host filter" }));
    const menu = await screen.findByRole("listbox", { name: "Hosts" });
    const studio = within(menu).getByRole("option", { name: /studio/ });
    expect(within(studio).getByRole("img", { name: "behind" })).toHaveAttribute(
      "title",
      "Update available: 0.2.0",
    );
    const box = within(menu).getByRole("option", { name: /box/ });
    expect(within(box).queryByRole("img", { name: "behind" })).toBeNull();
  });

  it("narrows the list to the chosen host", async () => {
    mockBackend();
    seedHosts();
    render(<Sidebar />);
    await userEvent.click(screen.getByRole("combobox", { name: "Host filter" }));
    await userEvent.click(await screen.findByRole("option", { name: /box/ }));
    expect(planeRows().map((row) => row.textContent)).toEqual(["shared"]);
    expect(screen.getByRole("combobox", { name: "Host filter" })).toHaveTextContent("box");
  });
});

describe("error boxes", () => {
  it("list every failing host and unreachable gateway under All hosts, with phase, message and Retry", async () => {
    const backend = mockBackend();
    seedHosts({ box: { state: "error", phase: "ssh", message: "Permission denied (publickey)." } });
    render(<Sidebar />);

    const box = screen.getByRole("alert", { name: "box · via server failed" });
    expect(box).toHaveTextContent("ssh");
    expect(box).toHaveTextContent("Permission denied (publickey).");
    const lab = screen.getByRole("alert", { name: "lab failed" });
    expect(lab).toHaveTextContent("connection refused");

    await userEvent.click(within(box).getByRole("button", { name: "Retry" }));
    expect(backend.called("daemon_retry")[0]?.args).toEqual({ host: BOX });
    await userEvent.click(within(lab).getByRole("button", { name: "Retry" }));
    expect(backend.called("gateway_retry")[0]?.args).toEqual({ url: LAB });
  });

  it("show only the chosen host's error", () => {
    mockBackend();
    seedHosts({ box: { state: "error", phase: "ssh", message: "Connection refused" } });
    act(() => useStore.setState({ hostFilter: LOCAL_ID }));
    render(<Sidebar />);
    expect(screen.queryByRole("alert")).toBeNull();
    act(() => useStore.setState({ hostFilter: BOX_ID }));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
});
