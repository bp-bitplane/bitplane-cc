import { RegistryProvider, useAtomValue } from "@effect/atom-react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Effect, Layer, Ref } from "effect";
import { KeyValueStore } from "effect/persistence";
import { AsyncResult, Atom } from "effect/reactivity";
import { useState } from "react";
import { CcSettingsFile, CcSettingsFileError } from "../../backend/state/CcSettingsFile";
import { DefaultCcSettingsState } from "../../backend/state/CcSettingsState";
import { DefaultDaemonStates } from "../../backend/state/DaemonStates";
import { DefaultGatewayState } from "../../backend/state/GatewayState";
import { jsonSettingsFile } from "../../backend/state/jsonSettingsFile";
import { FakeWebSocket, fakeSocket, GATEWAY_HELLO } from "../../test/fakeWebSocket";
import { settingsReply } from "../../test/settingsData";
import { daemonStateAtom, gatewayStateAtom, runtime } from "../app/atoms";
import type { DialogState } from "../dialogs/dialogState";
import { hostsView } from "../shell/sidebarView";
import { DefaultUiState } from "../state/UiState";
import { SettingsScreen } from "./SettingsScreen";
import { CC_PAGE, GATEWAY_PAGE, hostPage, type SettingsPageId } from "./settingsView";

const URL = "ws://gateway.test";
const DOC = { terminal: { shell: "/bin/zsh" } };

afterEach(() => {
  document.documentElement.removeAttribute("style");
});

describe("a host's page", () => {
  it("reads the host's settings when it opens, and saves the draft to its daemon", async () => {
    const { daemon } = await open(hostPage("local"));
    await answer(daemon, "settings.get", settingsReply(DOC));
    const shell = await screen.findByRole("textbox", { name: "Shell" });
    expect(shell).toHaveValue("/bin/zsh");

    await userEvent.clear(shell);
    await userEvent.type(shell, "/bin/fish");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const save = await answer(
      daemon,
      "settings.set",
      settingsReply({ terminal: { shell: "/bin/fish" } }, { revision: "r2", pendingRestart: true }),
    );

    expect(save.params).toEqual({
      revision: "r1",
      ops: [{ op: "set", path: ["terminal", "shell"], value: "/bin/fish" }],
    });
    expect(await screen.findByText(/Saved, not in effect yet/)).toBeInTheDocument();
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
    expect(
      within(nav()).getByRole("img", { name: "saved settings not in effect" }),
    ).toBeInTheDocument();
  });

  it("keeps the draft and says so when the file changed under it", async () => {
    const { daemon } = await open(hostPage("local"));
    await answer(daemon, "settings.get", settingsReply({ ...DOC, env: { A: "1" } }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Claude binary" }), "/bin/c");

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await fail(daemon, "settings.set", {
      code: -32010,
      message: "changed",
      data: { code: "SETTINGS_CHANGED" },
    });
    await answer(
      daemon,
      "settings.get",
      settingsReply({ ...DOC, env: { A: "2" } }, { revision: "r2" }),
      1,
    );

    expect(await screen.findByText(/The file changed since you opened it/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Claude binary" })).toHaveValue("/bin/c");
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
  });

  it("reads the settings again once the daemon is back from a restart", async () => {
    const { daemon, sockets } = await open(hostPage("local"));
    await answer(daemon, "settings.get", settingsReply(DOC));
    await screen.findByRole("textbox", { name: "Shell" });

    act(() => daemon.drop());
    const restarted = await connectDaemon(sockets, "d-2");
    await answer(
      restarted,
      "settings.get",
      settingsReply({ terminal: { shell: "/bin/fish" } }, { revision: "r2" }),
    );

    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Shell" })).toHaveValue("/bin/fish"),
    );
  }, 5000);

  it("asks for the restart over Settings, which stays open", async () => {
    const { daemon, dialog } = await open(hostPage("local"));
    await answer(daemon, "settings.get", settingsReply(DOC, { pendingRestart: true }));

    await userEvent.click(await screen.findByRole("button", { name: "Restart daemon" }));

    expect(dialog()).toEqual({
      kind: "settings",
      page: hostPage("local"),
      nested: { kind: "confirmRestart", hostId: "local", update: false },
    });
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
  });

  it("says why it couldn't read the settings", async () => {
    const { daemon } = await open(hostPage("local"));
    await fail(daemon, "settings.get", { code: -32603, message: "disk on fire" });

    expect(await screen.findByText("Couldn't read the settings: disk on fire")).toBeInTheDocument();
  });
});

describe("cc's page", () => {
  it("applies an accent at once and keeps it in cc's settings", async () => {
    const { stored } = await open(CC_PAGE);

    await userEvent.click(await screen.findByRole("button", { name: "Accent #ff8a4c" }));

    await waitFor(() => expect(JSON.parse(stored() ?? "{}")).toEqual({ accent: "#ff8a4c" }));
    expect(document.documentElement.style.length).toBeGreaterThan(0);
  });

  it("puts the accent back when cc's settings can't be saved", async () => {
    await open(CC_PAGE, { write: new CcSettingsFileError({ message: "disk full" }) });

    await userEvent.click(await screen.findByRole("button", { name: "Accent #ff8a4c" }));

    expect(await screen.findByText(/disk full/)).toBeInTheDocument();
    expect(document.documentElement.style.length).toBe(0);
  });
});

describe("the gateway's page", () => {
  it("names the gateway in cc's settings", async () => {
    const { stored } = await open(GATEWAY_PAGE);

    const name = await screen.findByRole("textbox", { name: /Name/ });
    await userEvent.clear(name);
    await userEvent.type(name, "Lab{Enter}");

    await waitFor(() =>
      expect(JSON.parse(stored() ?? "{}")).toEqual({ gateways: { [URL]: { name: "Lab" } } }),
    );
    expect(within(nav()).getByTitle("Lab")).toBeInTheDocument();
  });

  it("saves a host's icon on the gateway", async () => {
    const { gateway } = await open(GATEWAY_PAGE);

    await userEvent.click(await screen.findByRole("button", { name: "Icon for local" }));
    await userEvent.click(await screen.findByRole("button", { name: "ghost" }));
    const request = await answer(gateway, "gateway.hosts.setIcon", {});

    expect(request.params).toEqual({ id: "local", icon: "ghost" });
  });

  it("opens a host's page from its row", async () => {
    const { dialog } = await open(GATEWAY_PAGE);

    const hosts = await screen.findByRole("list", { name: "Hosts" });
    await userEvent.click(within(hosts).getByRole("button", { name: "local" }));

    expect(dialog()).toEqual({ kind: "settings", page: hostPage("local") });
  });
});

type FileOptions = { text?: string; write?: CcSettingsFileError };

// Settings over the app's own state, on a gateway listing one host, `local`, and that host's
// daemon, both played by the test over fake sockets. `stored` is cc's settings file.
async function open(page: SettingsPageId, file: FileOptions = {}) {
  const sockets = FakeWebSocket.opened.length;
  const stored = Ref.makeUnsafe<string | null>(file.text ?? null);
  const ccFile = Layer.succeed(
    CcSettingsFile,
    jsonSettingsFile({
      path: "/memory",
      read: Ref.get(stored),
      write: (text) => (file.write ? Effect.fail(file.write) : Ref.set(stored, text)),
    }),
  );
  const layer = Layer.empty.pipe(
    Layer.provideMerge(DefaultDaemonStates),
    Layer.provideMerge(DefaultGatewayState),
    Layer.provideMerge(DefaultUiState.pipe(Layer.provide(KeyValueStore.layerMemory))),
    Layer.provideMerge(DefaultCcSettingsState.pipe(Layer.provide(ccFile))),
    Layer.provide(fakeSocket),
  );
  let current: DialogState | null = { kind: "settings", page };

  function Screen() {
    const [dialog, setDialog] = useState<DialogState | null>(current);
    current = dialog;
    const gatewayResult = useAtomValue(gatewayStateAtom);
    const local = useAtomValue(daemonStateAtom("local"));
    const gateway = AsyncResult.isSuccess(gatewayResult) ? gatewayResult.value : undefined;
    const daemons = new Map([["local", AsyncResult.isSuccess(local) ? local.value : undefined]]);
    if (dialog?.kind !== "settings") return null;
    return (
      <SettingsScreen
        page={dialog.page}
        gatewayUrl={URL}
        gateway={gateway}
        daemons={daemons}
        hosts={hostsView({ gateway, daemons, filter: null })}
        setDialog={setDialog}
      />
    );
  }

  render(
    <RegistryProvider initialValues={[Atom.initialValue(runtime.layer, layer)]}>
      <Screen />
    </RegistryProvider>,
  );
  const gateway = await socket(sockets, (url) => url === `${URL}/ws`);
  await answer(gateway, "gateway.hello", GATEWAY_HELLO);
  await answer(gateway, "gateway.hosts.watch", {
    hosts: [{ id: "local", run: "gateway", transport: "local", status: { state: "ready" } }],
    pendingRestart: false,
  });
  const daemon = await connectDaemon(sockets, "d-1");
  return { gateway, daemon, sockets, stored: () => Ref.getUnsafe(stored), dialog: () => current };
}

// Plays `local`'s daemon on its next socket, past the hello and the first lists.
async function connectDaemon(after: number, instance: string) {
  const daemon = await socket(
    after,
    (url) => url.endsWith("/ws/hosts/local"),
    (ws) => ws.readyState !== FakeWebSocket.CLOSED,
  );
  await answer(daemon, "hello", {
    protocolVersion: 1,
    daemon: { name: "bitplane-sessiond", version: "1.0.0", instance, build: null },
    capabilities: [],
  });
  await answer(daemon, "session.list", { sessions: [] });
  await answer(daemon, "agent.list", { agents: [], kinds: [] });
  await answer(daemon, "job.list", { jobs: [] });
  return daemon;
}

async function socket(
  after: number,
  matches: (url: string) => boolean,
  open: (ws: FakeWebSocket) => boolean = () => true,
) {
  return waitFor(
    () => {
      const ws = FakeWebSocket.opened.slice(after).findLast((s) => matches(s.url) && open(s));
      if (!ws)
        throw new Error(
          `no socket yet: ${FakeWebSocket.opened
            .slice(after)
            .map((s) => s.url)
            .join(", ")}`,
        );
      return ws;
    },
    { timeout: 3000 },
  );
}

// Answers the `nth` request of `method` once it's sent, and gives the request.
async function answer(ws: FakeWebSocket, method: string, result: unknown, nth = 0) {
  const index = await Effect.runPromise(ws.indexOf(method, nth).pipe(Effect.timeout("3 seconds")));
  return act(() => Effect.runSync(ws.reply(index, result)));
}

async function fail(
  ws: FakeWebSocket,
  method: string,
  error: { code: number; message: string; data?: unknown },
) {
  const index = await Effect.runPromise(ws.indexOf(method).pipe(Effect.timeout("3 seconds")));
  return act(() => Effect.runSync(ws.replyError(index, error)));
}

const nav = () => screen.getByRole("navigation", { name: "Settings pages" });
