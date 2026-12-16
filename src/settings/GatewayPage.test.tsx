import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dialogs } from "../dialogs/Dialogs";
import type { GatewayView } from "../ipc";
import { gatewayPage, openSettings } from "../store/settings";
import { useStore } from "../store/store";
import {
  ccSettings,
  flush,
  gateway,
  mockBackend,
  ownGateway,
  plane,
  planesModel,
  seed,
  session,
  sessionsById,
} from "../test/fixtures";

const SERVER = "http://server:7420";
const OWN = "http://127.0.0.1:7420";

async function open(page: string, handlers: Parameters<typeof mockBackend>[0] = {}) {
  const backend = mockBackend({ gateway_set: () => ccSettings(), ...handlers });
  seed({
    gateways: [
      ownGateway("studio"),
      gateway(SERVER, "server", [{ key: { gateway: SERVER, host: "box" }, run: "user" }]),
    ],
  });
  render(<Dialogs />);
  act(() => openSettings(page));
  // Base UI moves focus into the dialog a frame after it opens.
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  return backend;
}

const card = () => screen.getByRole("region", { name: "Gateway" });

describe("gateway pages in Settings", () => {
  it("lists every gateway with its hosts in the nav, then Add gateway", async () => {
    await open("cc");
    const nav = screen.getByRole("navigation", { name: "Settings pages" });
    const pages = within(nav)
      .getAllByRole("button", { current: false })
      .map((button) => button.textContent)
      .filter(Boolean);
    expect(pages).toEqual(["studio", "studio", "server", "box", "Add gateway"]);
  });

  it("shows cc's own gateway, which can't be removed", async () => {
    await open(gatewayPage(OWN));
    expect(screen.getByRole("heading", { name: "studio" })).toBeInTheDocument();
    expect(card()).toHaveTextContent("bpg-server 0.1.0 · started by cc");
    expect(screen.getByRole("textbox", { name: "URL" })).toHaveValue(OWN);
    expect(screen.getByRole("button", { name: "Remove gateway" })).toBeDisabled();
  });

  it("shows a remote gateway's hosts, and opens a host's page from them", async () => {
    await open(gatewayPage(SERVER));
    expect(card()).toHaveTextContent("bpg-server 0.1.0 · remote");
    expect(card()).toHaveTextContent("Hosts1");
    const hosts = screen.getByRole("list", { name: "Hosts" });
    await userEvent.click(within(hosts).getByRole("button", { name: "box" }));
    expect(useStore.getState().settingsPage).toBe(`${SERVER}\u001fbox`);
  });

  it("adds a gateway by URL and name, then opens its page", async () => {
    const backend = await open("add-gateway");
    await userEvent.type(screen.getByRole("textbox", { name: "URL" }), "http://lab:7420");
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "lab{Enter}");
    expect(backend.called("gateway_set")[0]?.args).toEqual({ url: "http://lab:7420", name: "lab" });
    expect(useStore.getState().settingsPage).toBe(gatewayPage("http://lab:7420"));
  });

  it("says why a gateway can't be added", async () => {
    await open("add-gateway", {
      gateway_set: () => Promise.reject("lab:7420 isn't a gateway URL like http://host:7420"),
    });
    await userEvent.type(screen.getByRole("textbox", { name: "URL" }), "lab:7420{Enter}");
    expect(await screen.findByText(/isn't a gateway URL/)).toBeInTheDocument();
    expect(useStore.getState().settingsPage).toBe("add-gateway");
  });

  it("removes a gateway the user added, back to the cc page", async () => {
    const backend = await open(gatewayPage(SERVER), { gateway_remove: () => ccSettings() });
    await userEvent.click(screen.getByRole("button", { name: "Remove gateway" }));
    await flush();
    expect(backend.called("gateway_remove")[0]?.args).toEqual({ url: SERVER });
    expect(useStore.getState().settingsPage).toBe("cc");
  });

  it("shows a gateway with non-overlapping ranges as a clear error, with Retry", async () => {
    const backend = mockBackend();
    seed({
      gateways: [
        ownGateway(),
        gateway(SERVER, "server", [], {
          status: {
            kind: "failed",
            message:
              "the gateway at http://server:7420 refused cc: client speaks protocol 1..=1, this gateway 2..=2",
            log: null,
          },
        }),
      ],
    });
    render(<Dialogs />);
    act(() => openSettings(gatewayPage(SERVER)));
    expect(card()).toHaveTextContent(
      "refused cc: client speaks protocol 1..=1, this gateway 2..=2",
    );
    await userEvent.click(within(card()).getByRole("button", { name: "Retry" }));
    expect(backend.called("gateway_retry")[0]?.args).toEqual({ url: SERVER });
  });

  it("points at config.toml, revealing cc's own", async () => {
    const backend = await open(gatewayPage(OWN));
    expect(screen.getByText("/home/me/.bitplane/gateway/config.toml")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reveal" }));
    await flush();
    expect(backend.called("gateway_reveal_config")).toHaveLength(1);
  });

  it("renames a gateway, saved at once", async () => {
    const backend = await open(gatewayPage(SERVER));
    const name = screen.getByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "home{Enter}");
    expect(backend.called("gateway_set")[0]?.args).toEqual({ url: SERVER, name: "home" });
  });
});

describe("host icons on a gateway page", () => {
  const box = {
    key: { gateway: SERVER, host: "box" },
    run: "user" as const,
    transport: "system" as const,
  };

  async function openOn(
    gateways: GatewayView[],
    url: string,
    handlers: Parameters<typeof mockBackend>[0] = {},
    state: Parameters<typeof seed>[0] = {},
  ) {
    const backend = mockBackend({
      host_set_icon: () => null,
      gateway_restart: () => null,
      ...handlers,
    });
    seed({ gateways, ...state });
    render(<Dialogs />);
    act(() => openSettings(gatewayPage(url)));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    return backend;
  }

  it("saves a picked icon to the gateway, and Default removes it", async () => {
    const backend = await openOn(
      [ownGateway(), gateway(SERVER, "server", [{ ...box, icon: "cpu" }])],
      SERVER,
    );
    await userEvent.click(screen.getByRole("button", { name: "Icon for box" }));
    await userEvent.click(screen.getByRole("button", { name: "bug" }));
    await userEvent.click(screen.getByRole("button", { name: "Icon for box" }));
    await userEvent.click(screen.getByRole("button", { name: /^Default/ }));
    expect(backend.called("host_set_icon").map((call) => call.args)).toEqual([
      { host: box.key, icon: "bug" },
      { host: box.key, icon: null },
    ]);
  });

  it("shows a saved icon as pending until the gateway restarts", async () => {
    await openOn(
      [
        ownGateway(),
        gateway(SERVER, "server", [{ ...box, icon: "cpu", savedIcon: "bug" }], {
          pendingRestart: true,
        }),
      ],
      SERVER,
    );
    const hosts = screen.getByRole("list", { name: "Hosts" });
    expect(
      within(hosts).getByRole("img", { name: "Applies after the gateway restarts" }),
    ).toBeInTheDocument();
    expect(within(hosts).getByRole("img", { name: "bug" })).toBeInTheDocument();
  });

  it("says why an icon wasn't saved", async () => {
    await openOn([ownGateway(), gateway(SERVER, "server", [box])], SERVER, {
      host_set_icon: () => Promise.reject("host `box` isn't in config.toml any more"),
    });
    await userEvent.click(screen.getByRole("button", { name: "Icon for box" }));
    await userEvent.click(screen.getByRole("button", { name: "ghost" }));
    expect(
      await screen.findByText("Couldn't save: host `box` isn't in config.toml any more"),
    ).toBeInTheDocument();
  });

  it("can't change icons on a gateway too old to save them", async () => {
    await openOn(
      [ownGateway(), gateway(SERVER, "server", [box], { pendingRestart: null })],
      SERVER,
    );
    const picker = screen.getByRole("button", { name: "Icon for box" });
    expect(picker).toBeDisabled();
    expect(picker).toHaveAttribute("title", "Update the gateway to change icons");
  });

  it("restarts cc's own gateway at once with no running sessions", async () => {
    const own = { ...ownGateway(), restartable: true, pendingRestart: true };
    const backend = await openOn([own], OWN);
    const restart = screen.getByRole("button", { name: "Restart gateway" });
    expect(restart).toHaveAttribute("data-attention", "true");
    await userEvent.click(restart);
    await flush();
    expect(backend.called("gateway_restart")[0]?.args).toEqual({ url: OWN });
  });

  it("asks first when the gateway's local hosts run sessions", async () => {
    const own = { ...ownGateway(), restartable: true };
    const backend = await openOn(
      [own],
      OWN,
      { session_busy: ({ id }) => ({ busy: id === 2, processName: id === 2 ? "vim" : null }) },
      {
        planes: planesModel([plane("a")]),
        sessions: sessionsById(session(1, "a"), session(2, "a")),
      },
    );
    await userEvent.click(screen.getByRole("button", { name: "Restart gateway" }));
    const confirm = await screen.findByRole("dialog", { name: "Restart the gateway?" });
    expect(backend.called("gateway_restart")).toHaveLength(0);
    await userEvent.click(within(confirm).getByRole("button", { name: "Restart 2 sessions" }));
    expect(backend.called("gateway_restart")).toHaveLength(1);
  });

  it("can't restart a gateway cc didn't start, and says where to", async () => {
    await openOn(
      [
        ownGateway(),
        gateway(SERVER, "server", [{ ...box, savedIcon: "bug" }], { pendingRestart: true }),
      ],
      SERVER,
    );
    expect(screen.getByRole("button", { name: "Restart gateway" })).toBeDisabled();
    expect(card()).toHaveTextContent("Started outside cc: restart bpg-server on its machine.");
  });
});
