import type { GatewayHelloResult } from "@bitplane/protocol/schema";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { DaemonView, PlaneView } from "../shell/daemonView";
import { hostsView } from "../shell/sidebarView";
import { daemonData, host } from "../test/daemonData";
import { GATEWAY_HELLO } from "../test/fakeWebSocket";
import { type DialogActions, Dialogs } from "./Dialogs";
import type { DialogState } from "./dialogState";
import { paletteView } from "./paletteView";

const url = "ws://127.0.0.1:7422";

describe("the Palette (Palette (⌘P))", () => {
  it("switches to a plane, filtered by substring", async () => {
    const actions = { onClose: vi.fn(), onPalette: vi.fn() };
    show({ kind: "palette" }, actions);

    const input = screen.getByRole("combobox", { name: "Switch to plane" });
    fireEvent.change(input, { target: { value: "fix" } });
    fireEvent.click(await screen.findByRole("option", { name: /^fix/ }));

    expect(actions.onPalette).toHaveBeenCalledWith({
      kind: "selectPlane",
      plane: { hostId: "local", planeId: "fix" },
    });
  });

  it("shows each plane's session count, and the commands with their shortcuts", async () => {
    show({ kind: "palette" });

    expect(await screen.findByRole("option", { name: /^feat/ })).toHaveTextContent("1");
    expect(screen.getByRole("option", { name: /Refresh planes/ })).toHaveTextContent("⌘⇧R");
  });

  it("says when nothing matches", async () => {
    show({ kind: "palette" });

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzz" } });
    expect(await screen.findByText("No plane matches")).toBeInTheDocument();
  });
});

describe("the Launcher (Launcher (⌘T))", () => {
  it("starts what's picked in its plane", async () => {
    const actions = { onClose: vi.fn(), onStart: vi.fn() };
    show({ kind: "launcher", hostId: "local", planeId: "feat" }, actions);

    expect(screen.getByRole("combobox", { name: "Start in feat" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("option", { name: /Claude/ }));

    expect(actions.onClose).toHaveBeenCalled();
    expect(actions.onStart).toHaveBeenCalledWith(
      "local",
      feat,
      expect.objectContaining({ agent: { kind: "claude", resume: null, cwd: null } }),
    );
  });

  it("greys out a kind that can't start, with why", async () => {
    show({ kind: "launcher", hostId: "local", planeId: "feat" });

    const codex = await screen.findByRole("option", { name: /codex/ });
    expect(codex).toHaveAttribute("aria-disabled", "true");
    expect(codex).toHaveTextContent("codex isn't on PATH");
  });
});

it("shows the post-create log of the job, with what the cap dropped (Post-create log)", () => {
  const actions = { onClose: vi.fn() };
  show({ kind: "createLog", hostId: "local", planeId: "feat", job: "j1" }, actions, {
    jobLog: { job: "j1", lines: ["pnpm install", "exit 1"], dropped: 3 },
  });

  const dialog = screen.getByRole("dialog", { name: "Post-create log for feat" });
  expect(within(dialog).getByRole("log")).toHaveTextContent(
    "[3 earlier lines dropped] pnpm install exit 1",
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(actions.onClose).toHaveBeenCalled();
});

describe("closing a busy session (Close session?)", () => {
  const dialog = {
    kind: "closeSession",
    hostId: "local",
    session: "s1",
    processName: "pnpm",
  } as const;

  it("names what still runs, and closes on confirmation", async () => {
    const actions = { onClose: vi.fn(), onCloseSession: vi.fn() };
    show(dialog, actions);

    expect(screen.getByRole("dialog", { name: "Close session?" })).toHaveTextContent(
      "pnpm is still running.",
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Close" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(actions.onCloseSession).toHaveBeenCalledWith("local", "s1");
  });

  it("keeps the session on Cancel", () => {
    const actions = { onClose: vi.fn(), onCloseSession: vi.fn() };
    show(dialog, actions);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(actions.onClose).toHaveBeenCalled();
    expect(actions.onCloseSession).not.toHaveBeenCalled();
  });
});

describe("restarting the session daemon (Restart the session daemon?)", () => {
  it("lists the sessions that end, and restarts only once confirmed", () => {
    const actions = { onClose: vi.fn(), onRestartHost: vi.fn() };
    show({ kind: "confirmRestart", hostId: "local" }, actions);

    const dialog = screen.getByRole("dialog", { name: "Restart the session daemon?" });
    expect(within(dialog).getByRole("list", { name: "Running sessions" })).toHaveTextContent(
      "vimfeat",
    );
    expect(actions.onRestartHost).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Restart" }));
    expect(actions.onRestartHost).toHaveBeenCalledWith("local");
  });
});

describe("the session daemon info (Session daemon info)", () => {
  it("shows the gateway, the daemon, its status and its last hello reply", () => {
    show({ kind: "daemonInfo", hostId: "local" });

    const dialog = screen.getByRole("dialog", { name: "Session daemon" });
    const value = (label: string) => within(dialog).getByText(label).nextElementSibling;
    expect(value("Gateway")).toHaveTextContent(url);
    expect(value("Host")).toHaveTextContent("local");
    expect(value("Protocol")).toHaveTextContent("1");
    const [status, hello] = within(dialog).getAllByRole("log");
    expect(status).toHaveTextContent('"state": "ready"');
    expect(hello).toHaveTextContent('"protocolVersion": 1');
  });

  it("shows the gateway's last hello reply", () => {
    show({ kind: "daemonInfo", hostId: "local" }, undefined, undefined, GATEWAY_HELLO);

    const dialog = screen.getByRole("dialog", { name: "Session daemon" });
    const reply = within(dialog).getByText("Last gateway.hello reply").nextElementSibling;
    expect(reply).toHaveTextContent('"daemonVersion": "0.1.0"');
    expect(reply).toHaveTextContent('"name": "bpg-server"');
  });

  it("says what it doesn't know before the first hello", () => {
    show({ kind: "daemonInfo", hostId: "local" }, undefined, { hello: undefined });

    const dialog = screen.getByRole("dialog", { name: "Session daemon" });
    expect(within(dialog).getByText("Daemon").nextElementSibling).toHaveTextContent("unknown");
    expect(within(dialog).getByText("No hello reply yet.")).toBeInTheDocument();
    expect(within(dialog).getByText("No gateway hello yet.")).toBeInTheDocument();
  });
});

const feat: PlaneView = {
  id: "feat",
  root: "/planes/feat",
  plane: "feat",
  kind: "ready",
  findings: [],
  members: [],
  tabs: [
    { id: "s1", label: "vim", name: null, program: "vim", kind: null, seq: 1, lastActiveAt: 0 },
  ],
};

const fix: PlaneView = { ...feat, id: "fix", root: "/planes/fix", plane: "fix", tabs: [] };

const daemon: DaemonView = {
  planes: [feat, fix],
  kinds: [
    { kind: "claude", available: true, error: null },
    { kind: "codex", available: false, error: "codex isn't on PATH" },
  ],
  agents: [],
  adjutant: { on: false },
};

const noProjects = { kind: "loaded", projects: [] } as const;

function show(
  dialog: DialogState,
  actions: Partial<DialogActions> = {},
  state: Partial<ReturnType<typeof daemonData>> = {},
  gatewayHello?: GatewayHelloResult,
) {
  const data = { ...daemonData(), ...state };
  const states = new Map([["local", data]]);
  const hosts = hostsView({
    gateway: { hosts: [host("local")], error: undefined, hello: gatewayHello },
    daemons: states,
    filter: null,
  });
  const daemons = new Map([["local", daemon]]);
  return render(
    <Dialogs
      dialog={dialog}
      palette={paletteView({
        hosts,
        daemons,
        selected: null,
        activeSession: null,
        sidebarView: "planes",
        platform: "mac",
      })}
      hosts={hosts}
      daemons={daemons}
      states={states}
      gatewayUrl={url}
      gatewayHello={gatewayHello}
      platform="mac"
      actions={{ onClose: vi.fn(), loadProjects: async () => noProjects, ...actions }}
    />,
  );
}
