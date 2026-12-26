import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dialogs } from "../dialogs/Dialogs";
import type { DaemonInfo, Settings } from "../ipc";
import { hostId } from "../store/hosts";
import { openSettings } from "../store/settings";
import { applyDaemon, applySession } from "../store/store";
import {
  ccSettings,
  connectedDaemon,
  flush,
  gateway,
  hostSettings,
  LOCAL,
  LOCAL_ID,
  localDaemon,
  mockBackend,
  onLocal,
  ownGateway,
  plane,
  planesModel,
  resolved,
  SETTINGS_PATH,
  seed,
  session,
  sessionsById,
} from "../test/fixtures";

const info: DaemonInfo = {
  hello: '{ "protocolVersion": 1 }',
  gateway: "http://127.0.0.1:7420",
  gatewayHello: null,
  pid: 42,
  executable: "/cc/bitplane-sessiond",
  bundled: "/cc/bitplane-sessiond",
  socket: "/run/sessiond.sock",
  log: "/state/sessiond.log",
  startedAt: Date.now() - 2 * 60 * 60_000,
  host: "studio",
};

const DOC = { version: 1, env: { EDITOR: "vi", LESS: false } };

type Handlers = Record<string, (args: Record<string, unknown>) => unknown>;

function backend(settings: Settings | (() => Settings), more: Handlers = {}) {
  return mockBackend({
    host_settings_get: typeof settings === "function" ? settings : () => settings,
    daemon_info: () => info,
    cc_settings: () => ccSettings(),
    ...more,
  });
}

async function openOn(settings: Settings, more: Handlers = {}, page = LOCAL_ID) {
  const mock = backend(settings, more);
  seed({ ...onLocal(connectedDaemon()) });
  render(<Dialogs />);
  act(() => openSettings(page));
  if (page === LOCAL_ID) await screen.findAllByText(SETTINGS_PATH, { exact: false });
  return mock;
}

const envTable = () => screen.getByRole("table", { name: "[env]" });
const saveBar = () => screen.getByText(/unsaved change/).parentElement as HTMLElement;

describe("Settings dialog", () => {
  it("opens on the host page with its session daemon card", async () => {
    const mock = backend(hostSettings(DOC), {
      session_busy: ({ id }) => ({ busy: id === 2, processName: id === 2 ? "vim" : null }),
    });
    seed({
      ...onLocal(connectedDaemon()),
      planes: planesModel([plane("a")]),
      sessions: sessionsById(session(1, "a"), session(2, "a")),
    });
    render(<Dialogs />);
    act(() => openSettings());

    const card = await screen.findByRole("region", { name: "Session daemon" });
    await waitFor(() => expect(card).toHaveTextContent("2 running, 1 busy"));
    expect(card).toHaveTextContent("v0.1.0 · up 2h 0m · local");
    expect(card).toHaveTextContent("in effect");
    expect(card).toHaveTextContent(SETTINGS_PATH);
    expect(screen.getByRole("button", { name: "studio" })).toHaveAttribute("aria-current", "page");
    expect(mock.called("host_settings_get")).toHaveLength(1);
  });

  it("keeps the card's busy count to the sessions running now", async () => {
    backend(hostSettings(DOC), {
      session_busy: ({ id }) => ({ busy: id === 2, processName: id === 2 ? "vim" : null }),
    });
    seed({
      ...onLocal(connectedDaemon()),
      planes: planesModel([plane("a")]),
      sessions: sessionsById(session(1, "a"), session(2, "a")),
    });
    render(<Dialogs />);
    act(() => openSettings());
    const card = await screen.findByRole("region", { name: "Session daemon" });
    await waitFor(() => expect(card).toHaveTextContent("2 running, 1 busy"));

    act(() => applySession({ id: 2, session: null }));

    await waitFor(() => expect(within(card).getByText(/running/)).toHaveTextContent(/^1 running$/));
  });

  it("opens the daemon info dialog over itself from the card's bug icon", async () => {
    await openOn(hostSettings(DOC));
    await userEvent.click(screen.getByRole("button", { name: "Session daemon info" }));
    expect(await screen.findByRole("dialog", { name: "Session daemon" })).toHaveTextContent(
      "/run/sessiond.sock",
    );
    // Still open underneath; Base UI hides a dialog with one nested over it from assistive tech.
    expect(document.querySelector('[role="dialog"][aria-label="Settings"]')).toBeInTheDocument();
  });

  it("marks the host amber for saved changes not in effect", async () => {
    await openOn(hostSettings(DOC, { pendingRestart: true }));
    expect(screen.getByRole("img", { name: "saved settings not in effect" })).toBeInTheDocument();
  });

  it("marks the host red for a file that doesn't load", async () => {
    await openOn(
      hostSettings(null, {
        file: { status: { invalid: { message: "x", line: 1, col: 1 } }, document: null },
      }),
    );
    expect(screen.getByRole("img", { name: "settings problem" })).toBeInTheDocument();
  });

  it("marks the host red from hello's settings summary before settings.get answers", async () => {
    backend(() => new Promise<Settings>(() => undefined) as unknown as Settings);
    seed({
      ...onLocal(
        connectedDaemon({
          settings: { error: null, captureError: "/bin/zsh: timed out", warnings: 0 },
        }),
      ),
    });
    render(<Dialogs />);
    act(() => openSettings());
    expect(await screen.findByRole("img", { name: "settings problem" })).toBeInTheDocument();
  });

  it("edits env cells in place: Enter commits, Escape cancels", async () => {
    await openOn(hostSettings(DOC));
    await userEvent.click(within(envTable()).getByRole("button", { name: "EDITOR value" }));
    await userEvent.clear(screen.getByRole("textbox", { name: "EDITOR value" }));
    await userEvent.type(screen.getByRole("textbox", { name: "EDITOR value" }), "nvim{Enter}");
    expect(within(envTable()).getByRole("button", { name: "EDITOR value" })).toHaveTextContent(
      "nvim",
    );
    expect(saveBar()).toHaveTextContent("1 unsaved change");

    await userEvent.click(within(envTable()).getByRole("button", { name: "EDITOR value" }));
    await userEvent.type(screen.getByRole("textbox", { name: "EDITOR value" }), "x{Escape}");
    expect(within(envTable()).getByRole("button", { name: "EDITOR value" })).toHaveTextContent(
      /^nvim$/,
    );
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
  });

  it("unsets, sets, removes and adds variables, and saves them as one typed settings.set", async () => {
    const saved = hostSettings({ version: 1, env: { EDITOR: false, LESS: "", FOO: "" } });
    const mock = await openOn(hostSettings(DOC), { host_settings_set: () => saved });
    const row = (name: string) =>
      within(envTable())
        .getByRole("button", { name: `${name} name` })
        .closest("tr") as HTMLElement;

    await userEvent.click(within(row("EDITOR")).getByRole("button", { name: "unset" }));
    await userEvent.click(within(row("LESS")).getByRole("button", { name: "set" }));
    await userEvent.click(screen.getByRole("button", { name: "Add a variable to [env]" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Add a variable to [env]" }),
      "FOO{Enter}",
    );
    await userEvent.click(screen.getByRole("button", { name: "Add a variable to [env]" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Add a variable to [env]" }),
      "GONE{Enter}",
    );
    await userEvent.click(within(row("GONE")).getByRole("button", { name: "Remove GONE" }));

    expect(within(row("EDITOR")).getByText("unset")).toBeInTheDocument();
    expect(saveBar()).toHaveTextContent("3 unsaved changes");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(mock.called("host_settings_set")[0]?.args).toEqual({
      host: LOCAL,
      params: {
        revision: "r1",
        ops: [
          { op: "set", path: ["env", "EDITOR"], value: false },
          { op: "set", path: ["env", "LESS"], value: "" },
          { op: "set", path: ["env", "FOO"], value: "" },
        ],
      },
    });
    expect(await screen.findByText("No unsaved changes")).toBeInTheDocument();
  });

  it("keeps edits that don't clash when the file changed on disk", async () => {
    let reads = 0;
    const changed = hostSettings(
      { version: 1, env: { EDITOR: "code", LESS: false } },
      { revision: "r2" },
    );
    await openOn(hostSettings(DOC), {
      host_settings_get: () => (reads++ === 0 ? hostSettings(DOC) : changed),
      host_settings_set: () =>
        Promise.reject({ code: "changed", message: "changed since it was read" }),
    });
    await userEvent.click(within(envTable()).getByRole("button", { name: "EDITOR value" }));
    await userEvent.type(screen.getByRole("textbox", { name: "EDITOR value" }), "m{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Add a variable to [env]" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Add a variable to [env]" }),
      "FOO{Enter}",
    );

    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/The file changed on disk/)).toHaveTextContent(
      "review and save again",
    );
    expect(within(envTable()).getByRole("button", { name: "EDITOR value" })).toHaveTextContent(
      "code",
    );
    expect(within(envTable()).getByRole("button", { name: "FOO name" })).toBeInTheDocument();
    expect(saveBar()).toHaveTextContent("1 unsaved change");
  });

  it("shows a refused save in the save bar", async () => {
    await openOn(hostSettings(DOC), {
      host_settings_set: () =>
        Promise.reject({ code: "invalid", message: "ops[0] (set env.EDITOR): not a table", op: 0 }),
    });
    await userEvent.click(within(envTable()).getByRole("button", { name: "EDITOR value" }));
    await userEvent.type(screen.getByRole("textbox", { name: "EDITOR value" }), "m{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(saveBar()).toHaveTextContent("ops[0] (set env.EDITOR): not a table"),
    );
  });

  it("locks editing of a file that isn't valid TOML, naming the line and column", async () => {
    await openOn(
      hostSettings(null, {
        file: { status: { invalid: { message: "expected `=`", line: 3, col: 5 } }, document: null },
      }),
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      `${SETTINGS_PATH} is not valid TOML (line 3, column 5): expected \`=\``,
    );
    expect(screen.getByRole("note")).toHaveTextContent("Fix the file by hand");
    expect(screen.queryByRole("button", { name: "Add a variable to [env]" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Shell" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("locks editing of a file a newer daemon wrote", async () => {
    await openOn(
      hostSettings(
        { version: 2 },
        { file: { status: { newerVersion: { version: 2 } }, document: { version: 2 } } },
      ),
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      "written by a newer daemon (version 2); edit by hand or upgrade",
    );
    expect(screen.getByRole("textbox", { name: "Shell" })).toBeDisabled();
  });

  it("locks editing of a file it can't read, marking the host red", async () => {
    await openOn(
      hostSettings(null, {
        file: { status: { unreadable: { message: "Permission denied" } }, document: null },
      }),
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      `can't read ${SETTINGS_PATH}: Permission denied`,
    );
    expect(screen.getByRole("textbox", { name: "Shell" })).toBeDisabled();
    expect(screen.getByRole("img", { name: "settings problem" })).toBeInTheDocument();
  });

  it("says when sessions use the daemon's own environment, and when saved settings wait for a restart", async () => {
    await openOn(
      hostSettings(DOC, {
        pendingRestart: true,
        effective: resolved({
          capture: {
            enabled: true,
            timeoutSecs: 10,
            status: { failed: "/bin/zsh: timed out after 10s" },
          },
        }),
      }),
    );
    expect(screen.getByText(/using the daemon's own environment/)).toHaveTextContent(
      "using the daemon's own environment: /bin/zsh: timed out after 10s",
    );
    expect(
      screen.getByText("Saved, not in effect yet — restart the daemon (↻ above) to apply."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restart daemon" })).toHaveAttribute(
      "data-attention",
      "true",
    );
  });

  it("saves capture and shell as typed values, with the timeout off while capture is", async () => {
    const mock = await openOn(hostSettings({ version: 1, capture: { timeout_secs: 10 } }), {
      host_settings_set: () => hostSettings({ version: 1 }),
    });
    const timeout = screen.getByRole("spinbutton", { name: "Capture timeout in seconds" });
    await userEvent.clear(timeout);
    await userEvent.type(timeout, "30");
    await userEvent.click(screen.getByRole("checkbox"));
    expect(timeout).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Shell" }), "/bin/fish");

    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(mock.called("host_settings_set")[0]?.args).toEqual({
      host: LOCAL,
      params: {
        revision: "r1",
        ops: [
          { op: "set", path: ["capture", "timeout_secs"], value: 30 },
          { op: "set", path: ["capture", "enabled"], value: false },
          { op: "set", path: ["terminal", "shell"], value: "/bin/fish" },
        ],
      },
    });
  });

  it("shows where claude resolves following unsaved PATH edits, and flags a relative command", async () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a TOML ${VAR}
    await openOn(hostSettings({ version: 1, env: { PATH: "${PATH}" } }), {
      host_claude_lookup: ({ env }) =>
        (env as Record<string, string>).PATH?.startsWith("/opt/x")
          ? "/opt/x/claude"
          : "/usr/bin/claude",
    });
    const command = screen.getByRole("textbox", { name: "Claude binary" });
    await waitFor(() => expect(command).toHaveAttribute("placeholder", "/usr/bin/claude"));

    await userEvent.click(within(envTable()).getByRole("button", { name: "PATH value" }));
    await userEvent.clear(screen.getByRole("textbox", { name: "PATH value" }));
    await userEvent.type(screen.getByRole("textbox", { name: "PATH value" }), "/opt/x:{Enter}");
    await waitFor(() => expect(command).toHaveAttribute("placeholder", "/opt/x/claude"));

    // Enter removed the focused input, so the dialog takes the focus back in the next frame.
    await act(() => new Promise(requestAnimationFrame));
    await userEvent.type(command, "claude");
    expect(screen.getByText(/Must be an absolute path/)).toBeInTheDocument();
  });

  it("shows keys it doesn't know read-only", async () => {
    await openOn(
      hostSettings({
        version: 1,
        scrollback: { max_bytes: 10 },
        agent: { codex: { command: "x" } },
      }),
    );
    const other = screen.getByRole("group", { name: "Other keys" });
    expect(other).toHaveTextContent("scrollback.max_bytes = 10");
    expect(other).toHaveTextContent('agent.codex.command = "x"');
    expect(within(other).queryByRole("textbox")).toBeNull();
  });

  it("shows what's in effect behind ⓘ on hover, pinned by a click, and ⚠ for a warning", async () => {
    await openOn(
      hostSettings(
        { version: 1, env: { EDITOR: "vim", TERM: "xterm" } },
        {
          effective: resolved({ env: { EDITOR: "vi", TERM: null } }),
          next: {
            ...resolved({ env: { EDITOR: "vim", TERM: null } }),
            warnings: [
              {
                path: ["env", "TERM"],
                kind: "protectedVariable",
                message: "TERM is set by the daemon; ignored",
              },
            ],
          },
        },
      ),
    );
    const editor = screen.getByRole("button", { name: "EDITOR: what's in effect" });
    expect(editor).toHaveAttribute("data-tone", "pending");
    await userEvent.hover(editor);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("In effect nowvi");
    expect(tip).toHaveTextContent("After restartvim");
    await userEvent.unhover(editor);
    expect(screen.queryByRole("tooltip")).toBeNull();
    await userEvent.click(editor);
    await userEvent.unhover(editor);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    const term = screen.getByRole("button", { name: "TERM: what's in effect" });
    expect(term).toHaveTextContent("⚠");
    await userEvent.hover(term);
    expect(screen.getAllByRole("tooltip")[1]).toHaveTextContent(
      "TERM is set by the daemon; ignored",
    );
  });

  it("reads the new instance's settings after a daemon restart", async () => {
    let reads = 0;
    const mock = await openOn(hostSettings(DOC), {
      host_settings_get: () => hostSettings(DOC, { pendingRestart: reads++ === 0 }),
    });
    expect(screen.getByText(/Saved, not in effect yet/)).toBeInTheDocument();

    act(() => applyDaemon(localDaemon({ kind: "restarting" })));
    expect(screen.getByRole("region", { name: "Session daemon" })).toHaveTextContent("Restarting…");
    act(() => applyDaemon(localDaemon(connectedDaemon({ instance: "i2", restarted: true }))));

    await waitFor(() => expect(screen.queryByText(/Saved, not in effect yet/)).toBeNull());
    expect(mock.called("host_settings_get")).toHaveLength(2);
  });
});

describe("daemon restart from the card", () => {
  it("restarts at once with no running sessions", async () => {
    const mock = await openOn(hostSettings(DOC));
    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));
    expect(mock.called("daemon_restart")).toHaveLength(1);
    expect(screen.queryByRole("dialog", { name: "Restart the session daemon?" })).toBeNull();
  });

  it("confirms running sessions, busy ones highlighted, and warns that unsaved edits won't apply", async () => {
    const mock = backend(hostSettings(DOC), {
      session_busy: ({ id }) => ({ busy: id === 2, processName: id === 2 ? "cargo" : null }),
    });
    seed({
      ...onLocal(connectedDaemon()),
      planes: planesModel([plane("alpha"), plane("beta")]),
      sessions: sessionsById(
        session(1, "alpha", { name: "shell" }),
        session(2, "beta", { name: "build" }),
      ),
    });
    render(<Dialogs />);
    act(() => openSettings());
    await screen.findByText(SETTINGS_PATH);
    await userEvent.click(within(envTable()).getByRole("button", { name: "EDITOR value" }));
    await userEvent.type(screen.getByRole("textbox", { name: "EDITOR value" }), "m{Enter}");

    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));

    const confirm = await screen.findByRole("dialog", { name: "Restart the session daemon?" });
    const items = within(confirm).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("shellalpha");
    expect(items[0]).toHaveAttribute("data-busy", "false");
    expect(items[1]).toHaveTextContent("buildbetacargo");
    expect(items[1]).toHaveAttribute("data-busy", "true");
    expect(confirm).toHaveTextContent("1 unsaved change won't be applied");
    expect(mock.called("daemon_restart")).toHaveLength(0);

    await userEvent.click(within(confirm).getByRole("button", { name: "Restart 2 sessions" }));

    expect(mock.called("daemon_restart")).toHaveLength(1);
    expect(screen.queryByRole("dialog", { name: "Restart the session daemon?" })).toBeNull();
    expect(saveBar()).toHaveTextContent("1 unsaved change");
  });

  it("stays connected and says so when the daemon refuses", async () => {
    await openOn(hostSettings(DOC), { daemon_restart: () => Promise.reject("busy saving") });
    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));
    expect(
      await screen.findByText("Couldn't restart the session daemon: busy saving"),
    ).toBeInTheDocument();
  });

  it("clears a refused restart when dismissed, and on the next attempt", async () => {
    let refuse = true;
    await openOn(hostSettings(DOC), {
      daemon_restart: () => (refuse ? Promise.reject("busy saving") : null),
    });
    const refused = "Couldn't restart the session daemon: busy saving";
    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));
    await userEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(refused)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));
    expect(await screen.findByText(refused)).toBeInTheDocument();
    refuse = false;
    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));
    await waitFor(() => expect(screen.queryByText(refused)).toBeNull());
  });

  it("clears a refused restart once a new daemon instance connects", async () => {
    await openOn(hostSettings(DOC), { daemon_restart: () => Promise.reject("no reply") });
    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));
    expect(
      await screen.findByText("Couldn't restart the session daemon: no reply"),
    ).toBeInTheDocument();

    act(() => applyDaemon(localDaemon(connectedDaemon({ instance: "i2", restarted: true }))));

    expect(screen.queryByText("Couldn't restart the session daemon: no reply")).toBeNull();
  });

  it("shows a failed restart on the card", async () => {
    await openOn(hostSettings(DOC));
    act(() =>
      applyDaemon(
        localDaemon({
          kind: "failed",
          message: "did not answer within 5s",
          log: "/s/d.log",
          daemonRestart: true,
          gateway: false,
        }),
      ),
    );
    expect(screen.getByRole("region", { name: "Session daemon" })).toHaveTextContent(
      "Restart failed: did not answer within 5s Log: /s/d.log",
    );
    expect(screen.getByRole("button", { name: "Restart daemon" })).toBeDisabled();
  });
});

describe("a daemon behind its gateway", () => {
  /** cc's own gateway runs daemon `gatewayDaemon`; `local` runs `running`. */
  function seedVersions(running: string, gatewayDaemon: string) {
    const own = ownGateway();
    if (own.status.kind === "connected") own.status.daemonVersion = gatewayDaemon;
    seed({
      gateways: [own],
      daemons: { [LOCAL_ID]: connectedDaemon({ version: running }) },
      planes: planesModel([plane("alpha")]),
      sessions: sessionsById(session(1, "alpha", { name: "shell" })),
    });
  }

  it("offers an update to the gateway's version, confirmed as one", async () => {
    const mock = backend(hostSettings(DOC), {
      session_busy: () => ({ busy: false, processName: null }),
    });
    seedVersions("0.1.0", "0.2.0");
    render(<Dialogs />);
    act(() => openSettings());

    const card = await screen.findByRole("region", { name: "Session daemon" });
    expect(card).toHaveTextContent("v0.1.0");
    expect(card).toHaveTextContent("Update available: 0.2.0");
    expect(within(card).getByRole("img", { name: "behind" })).toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Restart daemon" })).toBeNull();

    await userEvent.click(within(card).getByRole("button", { name: "Update" }));

    const confirm = await screen.findByRole("dialog", { name: "Update restarts 1 session" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Update" }));
    expect(mock.called("daemon_restart").map((call) => call.args.update)).toEqual([true]);
  });

  it("restarts a daemon newer than the gateway's, never updating it", async () => {
    const mock = backend(hostSettings(DOC), {
      session_busy: () => ({ busy: false, processName: null }),
    });
    seedVersions("0.3.0", "0.2.0");
    render(<Dialogs />);
    act(() => openSettings());

    const card = await screen.findByRole("region", { name: "Session daemon" });
    expect(card).not.toHaveTextContent("Update available");
    expect(within(card).queryByRole("img", { name: "behind" })).toBeNull();
    await userEvent.click(within(card).getByRole("button", { name: "Restart daemon" }));
    const confirm = await screen.findByRole("dialog", { name: "Restart the session daemon?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Restart 1 session" }));
    expect(mock.called("daemon_restart").map((call) => call.args.update)).toEqual([false]);
  });
});

describe("a user-run host", () => {
  const SERVER = "http://server:7420";
  const box = { gateway: SERVER, host: "box" };

  it("shows its daemon's version, no Restart, and says to restart it there", async () => {
    backend(hostSettings(DOC));
    seed({
      gateways: [
        ownGateway(),
        gateway(SERVER, "server", [{ key: box, run: "user", transport: "system" }]),
      ],
      daemons: { [hostId(box)]: connectedDaemon({ version: "0.0.9" }) },
    });
    render(<Dialogs />);
    act(() => openSettings(hostId(box)));

    const card = await screen.findByRole("region", { name: "Session daemon" });
    expect(card).toHaveTextContent("v0.0.9");
    expect(card).toHaveTextContent("run on the host");
    expect(card).toHaveTextContent("This daemon is run on the host; restart it there");
    expect(within(card).queryByRole("button", { name: "Restart daemon" })).toBeNull();
    expect(card).not.toHaveTextContent("Update available");
    expect(screen.getByRole("heading", { name: "box · via server" })).toBeInTheDocument();
  });

  it("lists every host, each with its own page", async () => {
    const mock = backend(hostSettings(DOC));
    seed({
      gateways: [
        ownGateway(),
        gateway(SERVER, "server", [{ key: box, run: "user", transport: "system" }]),
      ],
      daemons: { [LOCAL_ID]: connectedDaemon(), [hostId(box)]: connectedDaemon() },
    });
    render(<Dialogs />);
    act(() => openSettings(LOCAL_ID));
    await screen.findAllByText(SETTINGS_PATH, { exact: false });

    await userEvent.click(screen.getByRole("button", { name: "box" }));

    await waitFor(() =>
      expect(mock.called("host_settings_get").map((call) => call.args.host)).toEqual([LOCAL, box]),
    );
  });
});

describe("cc page", () => {
  afterEach(() => document.documentElement.removeAttribute("style"));

  it("applies a picked accent at once and saves it", async () => {
    const mock = await openOn(
      hostSettings(DOC),
      {
        cc_settings_set_accent: ({ accent }) => ccSettings({ accent: accent as string }),
      },
      "cc",
    );
    seed({ cc: ccSettings(), settingsPage: "cc", ...onLocal(connectedDaemon()) });
    await flush();

    await userEvent.click(screen.getByRole("button", { name: "Accent #ff8a4c" }));

    const style = document.documentElement.style;
    expect(style.getPropertyValue("--custom-primary-dark")).toBe("#ff8a4c");
    expect(style.getPropertyValue("--custom-primary-soft-dark")).toBe("rgba(255, 138, 76, 0.14)");
    expect(mock.called("cc_settings_set_accent")[0]?.args).toEqual({ accent: "#ff8a4c" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Accent #ff8a4c" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );

    const hex = screen.getByRole("textbox", { name: "Accent hex" });
    await userEvent.clear(hex);
    await userEvent.type(hex, "#123456{Enter}");
    expect(style.getPropertyValue("--custom-primary-dark")).toBe("#123456");
  });

  it("locks a cc file that doesn't load, keeping unknown keys read-only", async () => {
    mockBackend();
    seed({
      settingsPage: "cc",
      cc: ccSettings({
        file: {
          status: { newerVersion: { version: 3 } },
          document: { version: 3, font: "Iosevka" },
        },
      }),
    });
    render(<Dialogs />);
    expect(screen.getByRole("note")).toHaveTextContent("written by a newer cc (version 3)");
    expect(screen.getByRole("button", { name: "Accent #ff8a4c" })).toBeDisabled();
    expect(screen.getByRole("group", { name: "Other keys" })).toHaveTextContent('font = "Iosevka"');
  });

  it("locks a cc file it can't read", () => {
    mockBackend();
    seed({
      settingsPage: "cc",
      cc: ccSettings({
        file: { status: { unreadable: { message: "Permission denied" } }, document: null },
      }),
    });
    render(<Dialogs />);
    expect(screen.getByRole("note")).toHaveTextContent(
      "can't read /home/me/.config/bitplane/cc/settings.toml: Permission denied",
    );
    expect(screen.getByRole("button", { name: "Accent #ff8a4c" })).toBeDisabled();
  });

  it("warns about a bad accent", () => {
    mockBackend();
    seed({
      settingsPage: "cc",
      cc: ccSettings({
        warnings: [{ path: ["accent"], kind: "invalidValue", message: "accent must be a colour" }],
      }),
    });
    render(<Dialogs />);
    expect(screen.getByText("⚠ accent must be a colour")).toBeInTheDocument();
  });
});
