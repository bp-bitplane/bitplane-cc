import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dialogs } from "../dialogs/Dialogs";
import { gatewayPage, openSettings } from "../store/settings";
import { useStore } from "../store/store";
import { ccSettings, flush, gateway, mockBackend, ownGateway, seed } from "../test/fixtures";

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
