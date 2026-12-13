import { render, screen, within } from "@testing-library/react";
import { LOCAL_ID, mockBackend, onLocal, seed } from "../test/fixtures";
import { Dialogs } from "./Dialogs";

describe("daemon info dialog", () => {
  it("shows the gateway, the process, its paths, the live status and the last hello replies", () => {
    mockBackend();
    seed({
      ...onLocal({
        kind: "connected",
        version: "0.1.0",
        instance: "i1",
        restarted: false,
        modules: [],
        settings: { error: null, captureError: null, warnings: 0 },
      }),
      dialog: {
        kind: "daemonInfo",
        host: LOCAL_ID,
        info: {
          hello: '{ "protocolVersion": 1 }',
          gateway: "http://127.0.0.1:7420",
          gatewayHello: '{ "daemonVersion": "0.1.0" }',
          pid: 42,
          executable: "/usr/local/bin/bitplane-sessiond",
          bundled: "/cc/bitplane-sessiond",
          startedAt: null,
          host: "mac",
          socket: "/run/sessiond.sock",
          log: "/state/sessiond.log",
        },
      },
    });
    render(<Dialogs />);
    const dialog = screen.getByRole("dialog", { name: "Session daemon" });
    expect(within(dialog).getByText("42")).toBeInTheDocument();
    expect(within(dialog).getByText("/usr/local/bin/bitplane-sessiond")).toBeInTheDocument();
    expect(within(dialog).getByText("/run/sessiond.sock")).toBeInTheDocument();
    expect(within(dialog).getByText(/"instance": "i1"/)).toBeInTheDocument();
    expect(within(dialog).getByText('{ "protocolVersion": 1 }')).toBeInTheDocument();
    expect(within(dialog).getByText("http://127.0.0.1:7420")).toBeInTheDocument();
    expect(within(dialog).getByText('{ "daemonVersion": "0.1.0" }')).toBeInTheDocument();
  });

  it("says what it doesn't know before the first hello", () => {
    mockBackend();
    seed({ dialog: { kind: "daemonInfo", host: LOCAL_ID, info: null } });
    render(<Dialogs />);
    expect(screen.getByText("No hello reply yet.")).toBeInTheDocument();
    expect(screen.getAllByText("unknown")).toHaveLength(6);
  });
});
