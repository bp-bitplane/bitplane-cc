import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DaemonStatus } from "../ipc";
import { applyDaemon, useStore } from "../store/store";
import { mockBackend, seed } from "../test/fixtures";
import { Dialogs } from "./Dialogs";

const outdated: DaemonStatus = {
  kind: "connected",
  version: "0.1.0",
  instance: "i1",
  restarted: false,
  modules: [],
  update: { busy: 2 },
  settings: { error: null, captureError: null, warnings: 0 },
};

describe("daemon update dialog", () => {
  it("asks before restarting busy sessions and hands over on Restart now", async () => {
    const backend = mockBackend();
    seed({});
    applyDaemon(outdated);
    render(<Dialogs />);
    const dialog = screen.getByRole("dialog", { name: "Update restarts 2 sessions" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Restart now" }));
    expect(backend.called("daemon_update_now")).toHaveLength(1);
    expect(useStore.getState().dialog).toBeNull();
  });

  it("asks no more this run after Later", async () => {
    const backend = mockBackend();
    seed({});
    applyDaemon(outdated);
    render(<Dialogs />);
    await userEvent.click(screen.getByRole("button", { name: "Later" }));
    applyDaemon({ ...outdated, instance: "i2" });
    expect(useStore.getState().dialog).toBeNull();
    expect(backend.called("daemon_update_now")).toHaveLength(0);
  });
});

describe("daemon info dialog", () => {
  it("shows the process, its paths, the live status and the last hello reply", () => {
    mockBackend();
    seed({
      daemon: {
        kind: "connected",
        version: "0.1.0",
        instance: "i1",
        restarted: false,
        modules: [],
        update: null,
        settings: { error: null, captureError: null, warnings: 0 },
      },
      dialog: {
        kind: "daemonInfo",
        info: {
          hello: '{ "protocolVersion": 1 }',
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
  });

  it("says what it doesn't know before the first hello", () => {
    mockBackend();
    seed({ dialog: { kind: "daemonInfo", info: null } });
    render(<Dialogs />);
    expect(screen.getByText("No hello reply yet.")).toBeInTheDocument();
    expect(screen.getAllByText("unknown")).toHaveLength(5);
  });
});
