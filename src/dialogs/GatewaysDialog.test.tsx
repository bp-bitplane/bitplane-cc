import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ccSettings, flush, gateway, mockBackend, ownGateway, seed } from "../test/fixtures";
import { Dialogs } from "./Dialogs";

const SERVER = "http://server:7420";

function open(handlers: Parameters<typeof mockBackend>[0] = {}) {
  const backend = mockBackend({ gateway_set: () => ccSettings(), ...handlers });
  seed({
    gateways: [
      ownGateway("studio"),
      gateway(SERVER, "server", [{ key: { gateway: SERVER, host: "box" }, run: "user" }]),
    ],
    dialog: { kind: "gateways" },
  });
  render(<Dialogs />);
  return backend;
}

describe("Gateways dialog", () => {
  it("always lists cc's own gateway, which can't be removed", () => {
    open();
    const own = screen.getByRole("listitem", { name: "studio" });
    expect(own).toHaveTextContent("http://127.0.0.1:7420");
    expect(own).toHaveTextContent("this computer");
    expect(within(own).queryByRole("button", { name: "Remove" })).toBeNull();
    const server = screen.getByRole("listitem", { name: "server" });
    expect(server).toHaveTextContent("bpg-server 0.1.0 · 1 host");
  });

  it("adds a gateway by URL and name", async () => {
    const backend = open();
    await userEvent.type(screen.getByRole("textbox", { name: "Gateway URL" }), "http://lab:7420");
    await userEvent.type(screen.getByRole("textbox", { name: "Gateway name" }), "lab");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(backend.called("gateway_set")[0]?.args).toEqual({ url: "http://lab:7420", name: "lab" });
  });

  it("says why a gateway can't be added", async () => {
    open({
      gateway_set: () => Promise.reject("lab:7420 isn't a gateway URL like http://host:7420"),
    });
    await userEvent.type(screen.getByRole("textbox", { name: "Gateway URL" }), "lab:7420");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText(/isn't a gateway URL/)).toBeInTheDocument();
  });

  it("removes a gateway the user added", async () => {
    const backend = open({ gateway_remove: () => ccSettings() });
    const server = screen.getByRole("listitem", { name: "server" });
    await userEvent.click(within(server).getByRole("button", { name: "Remove" }));
    expect(backend.called("gateway_remove")[0]?.args).toEqual({ url: SERVER });
  });

  it("shows a gateway with non-overlapping ranges as a clear error", () => {
    mockBackend();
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
      dialog: { kind: "gateways" },
    });
    render(<Dialogs />);
    expect(screen.getByRole("listitem", { name: "server" })).toHaveTextContent(
      "refused cc: client speaks protocol 1..=1, this gateway 2..=2",
    );
  });

  it("points at config.toml, revealing cc's own", async () => {
    const backend = open();
    expect(screen.getByText("/home/me/.bitplane/gateway/config.toml")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reveal" }));
    await flush();
    expect(backend.called("gateway_reveal_config")).toHaveLength(1);
  });

  it("renames a gateway", async () => {
    const backend = open();
    const name = screen.getByRole("textbox", { name: `Name of ${SERVER}` });
    await userEvent.clear(name);
    await userEvent.type(name, "home{Enter}");
    expect(backend.called("gateway_set")[0]?.args).toEqual({ url: SERVER, name: "home" });
  });
});
