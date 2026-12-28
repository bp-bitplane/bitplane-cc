import type { Session } from "@bitplane/protocol/schema";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AsyncResult } from "effect/reactivity";
import { agent, daemonData, host, listed, row, session } from "../../test/daemonData";
import type { PlaneFileTabs } from "../state/fileTabs";
import { daemonView } from "./daemonView";
import type { FileTabPaneView } from "./SessionTabs";
import { Shell } from "./Shell";
import { hostsView } from "./sidebarView";
import { paneView } from "./tabsView";

vi.mock("../file-tab/DiffView", () => ({
  default: (props: { contents?: string }) => <pre data-testid="diff-view">{props.contents}</pre>,
  highlightCode: async () => null,
}));

const url = "ws://127.0.0.1:7422";
const selected = { hostId: "local", planeId: "feat" };
const main = { screen: "tabs", ...selected } as const;

const shell = { ...session("s1", 1, "feat"), title: "zsh" };
const busy = { ...session("s2", 2, "feat"), agent: { kind: "claude" } };
const waiting = { ...session("s3", 3, "feat"), agent: { kind: "claude" } };
const agents = [
  agent("s2", { state: { kind: "busy" } }),
  agent("s3", { agentSession: "a-s3", state: { kind: "waiting", reason: "permission" } }),
];

it("shows the plane's tabs and the active one's pane (Shell session with Source control)", () => {
  renderTabs([shell, busy]);

  const tabs = screen.getByRole("tablist", { name: "Tabs in feat" });
  expect(
    within(tabs)
      .getAllByRole("tab")
      .map((t) => t.getAttribute("aria-label")),
  ).toEqual(["1 · zsh", "2 · shell"]);
  expect(screen.getByRole("tab", { name: "1 · zsh" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("region", { name: "zsh" })).toBeInTheDocument();
  expect(screen.queryByText(/isn't available in the browser/)).toBeNull();
});

it("shows the tab last active in the plane", () => {
  renderTabs([shell, busy], { activeTab: { local: { feat: "s2" } } });

  expect(screen.getByRole("tab", { name: "2 · shell" })).toHaveAttribute("aria-selected", "true");
});

it("badges an agent's tab with what it's doing (Claude agent busy, Claude agent waiting)", () => {
  renderTabs([shell, busy, waiting], { activeTab: { local: { feat: "s3" } } });

  const tabs = screen.getByRole("tablist", { name: "Tabs in feat" });
  expect(within(tabs).getByRole("img", { name: "Agent busy" })).toBeInTheDocument();
  expect(
    within(tabs).getByRole("img", { name: "Agent waiting for permission" }),
  ).toBeInTheDocument();
});

it("numbers the tabs while ⌘ is held (⌘ held: numbered tabs)", () => {
  renderTabs([shell, busy], { platform: "mac" });
  const tabs = screen.getByRole("tablist", { name: "Tabs in feat" });

  act(() => {
    fireEvent.keyDown(window, { key: "Meta", metaKey: true });
  });
  expect(within(tabs).getByRole("tab", { name: "1 · zsh" })).toHaveTextContent("1zsh");
  expect(within(tabs).getByRole("tab", { name: "2 · shell" })).toHaveTextContent("2shell");

  act(() => {
    fireEvent.keyUp(window, { key: "Meta", metaKey: false });
  });
  expect(within(tabs).getByRole("tab", { name: "1 · zsh" })).toHaveTextContent(/^zsh$/);
});

it("selects, closes and opens tabs", () => {
  const actions = { onSelectSession: vi.fn(), onCloseSession: vi.fn(), onNewSession: vi.fn() };
  renderTabs([shell, busy], { actions });

  fireEvent.click(screen.getByRole("tab", { name: "2 · shell" }));
  expect(actions.onSelectSession).toHaveBeenCalledWith(selected, "s2");
  fireEvent.click(screen.getByRole("button", { name: "Close 1 · zsh" }));
  expect(actions.onCloseSession).toHaveBeenCalledWith("local", "s1");
  fireEvent.click(screen.getByRole("button", { name: "New session" }));
  expect(actions.onNewSession).toHaveBeenCalled();
});

it("renames a tab in place: Enter keeps the name, Escape drops it, empty clears it", () => {
  const onRenameSession = vi.fn();
  renderTabs([shell], { actions: { onRenameSession } });

  fireEvent.doubleClick(screen.getByRole("tab", { name: "1 · zsh" }));
  const field = screen.getByRole("textbox", { name: "Rename 1 · zsh" });
  expect(field).toHaveAttribute("placeholder", "zsh");
  fireEvent.change(field, { target: { value: "  build " } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(onRenameSession).toHaveBeenCalledWith("local", "s1", "build");
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

  fireEvent.doubleClick(screen.getByRole("tab", { name: "1 · zsh" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "other" } });
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
  expect(onRenameSession).toHaveBeenCalledTimes(1);

  cleanup();
  renderTabs([{ ...shell, name: "build" }], { actions: { onRenameSession } });
  fireEvent.doubleClick(screen.getByRole("tab", { name: "1 · build" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
  fireEvent.blur(screen.getByRole("textbox"));
  expect(onRenameSession).toHaveBeenLastCalledWith("local", "s1", null);
});

it("shows the program's title beside a named tab", () => {
  renderTabs([{ ...shell, name: "build" }]);

  expect(screen.getByRole("tab", { name: "1 · build" })).toHaveTextContent("buildzsh");
});

it("restarts or closes a shell that exited (Shell exited)", () => {
  const actions = { onRestartSession: vi.fn(), onCloseSession: vi.fn() };
  renderTabs([{ ...shell, status: { state: "exited", code: 1 } }], { actions });

  const bar = screen.getByRole("status");
  expect(bar).toHaveTextContent("[process exited with code 1]");
  fireEvent.click(within(bar).getByRole("button", { name: "Restart" }));
  expect(actions.onRestartSession).toHaveBeenCalledWith("local", "s1");
  fireEvent.click(within(bar).getByRole("button", { name: "Close" }));
  expect(actions.onCloseSession).toHaveBeenCalledWith("local", "s1");
});

it("shows a session whose status this build doesn't know as running, with no bar (Unknown session status)", () => {
  renderTabs([{ ...shell, status: { state: "unknown" } }]);

  expect(screen.getByRole("region", { name: "zsh" })).toBeInTheDocument();
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("button", { name: /Restart|Resume|Retry/ })).toBeNull();
});

it("retries a shell that couldn't start (Shell couldn't start)", () => {
  const error = "spawn /bin/zshh: No such file or directory (os error 2)";
  renderTabs([{ ...shell, status: { state: "spawnFailed", error } }]);

  const bar = screen.getByRole("status");
  expect(bar).toHaveTextContent(error);
  expect(within(bar).getByRole("button", { name: "Retry" })).toBeEnabled();
});

it("can't restart a shell whose root is gone", () => {
  renderTabs([{ ...shell, status: { state: "exited", code: 0 }, rootGone: true }]);

  expect(screen.getByRole("button", { name: "Restart" })).toBeDisabled();
});

it("resumes or closes Claude once it exited (Claude exited)", () => {
  const actions = { onRestartSession: vi.fn(), onCloseSession: vi.fn() };
  renderTabs([{ ...busy, status: { state: "exited", code: 1 } }], {
    actions,
    agents: [agent("s2", { state: { kind: "exited" } })],
  });

  const card = screen.getByRole("alertdialog", { name: "Claude exited" });
  expect(card).toHaveTextContent("Claude exited (code 1)");
  fireEvent.click(within(card).getByRole("button", { name: "Resume" }));
  expect(actions.onRestartSession).toHaveBeenCalledWith("local", "s2");
  expect(within(card).getByRole("button", { name: "OK" })).toHaveFocus();
  fireEvent.keyDown(card, { key: "Escape" });
  expect(actions.onCloseSession).toHaveBeenCalledWith("local", "s2");
});

it("retries Claude when it couldn't start (Claude couldn't start)", () => {
  const error = "spawn claude: No such file or directory (os error 2)";
  renderTabs([{ ...busy, status: { state: "spawnFailed", error } }], { agents: [] });

  const card = screen.getByRole("alertdialog", { name: "Claude couldn't start" });
  expect(card).toHaveTextContent(error);
  expect(within(card).getByRole("button", { name: "Retry" })).toBeInTheDocument();
});

it("can't open a session in a host it isn't connected to", () => {
  renderTabs([shell], { state: "connecting", actions: { onNewSession: vi.fn() } });

  expect(screen.getByRole("button", { name: "New session" })).toBeDisabled();
  expect(screen.getByText("Reconnecting to local…")).toBeInTheDocument();
});

describe("file tabs", () => {
  const files = (active: string | null): PlaneFileTabs => ({
    tabs: [
      { path: "src/app.ts", mode: "worktree", pinned: true },
      { path: "README.md", mode: "file", pinned: true },
    ],
    active,
  });

  it("follow the sessions, each named by its file", () => {
    renderTabs([shell], { fileTabs: files(null) });

    expect(
      within(screen.getByRole("tablist", { name: "Tabs in feat" }))
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual(["zsh", "app.ts (Working Tree)", "README.md"]);
    expect(screen.getByRole("tab", { name: "README.md" })).toHaveAttribute("title", "feat");
    expect(screen.getByRole("tab", { name: "app.ts (Working Tree)" })).toHaveAttribute(
      "title",
      "feat/src",
    );
  });

  it("show the active one's file in place of the terminal", async () => {
    renderTabs([shell], {
      fileTabs: files("file:README.md"),
      fileTab: {
        reader: {
          diff: async () => ({ kind: "plain" }),
          text: async () => ({ kind: "text", contents: "# hi" }),
          contents: async () => ({ old: "", new: "" }),
          isFolder: async () => false,
        },
        version: 1,
        diffStyle: "unified",
        preview: false,
      },
    });

    expect(screen.getByRole("tab", { name: "README.md" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "1 · zsh" })).toHaveAttribute("aria-selected", "false");
    const region = screen.getByRole("region", { name: "README.md" });
    expect(await within(region).findByTestId("diff-view")).toHaveTextContent("# hi");
    expect(screen.queryByRole("region", { name: "zsh" })).toBeNull();
  });

  it("show nothing of the last file while the next one reads", async () => {
    const fileTab: FileTabPaneView = {
      reader: {
        diff: async () => ({ kind: "plain" }),
        text: (path) => (path === "README.md" ? new Promise(() => {}) : Promise.resolve(text)),
        contents: async () => ({ old: "", new: "" }),
        isFolder: async () => false,
      },
      version: 1,
      diffStyle: "unified",
      preview: false,
    };
    const text = { kind: "text", contents: "app" } as const;
    const { rerender } = renderTabs([shell], { fileTabs: files("worktree:src/app.ts"), fileTab });
    expect(await screen.findByTestId("diff-view")).toHaveTextContent("app");

    rerender(shellOf([shell], { fileTabs: files("file:README.md"), fileTab }));

    const region = screen.getByRole("region", { name: "README.md" });
    expect(within(region).queryByTestId("diff-view")).toBeNull();
  });

  it("pin on a double-click", () => {
    const onPinFileTab = vi.fn();
    renderTabs([shell], {
      fileTabs: { tabs: [{ path: "a.md", mode: "file", pinned: false }], active: null },
      actions: { onPinFileTab },
    });

    fireEvent.doubleClick(screen.getByRole("tab", { name: "a.md" }));
    expect(onPinFileTab).toHaveBeenCalledWith("file:a.md");
  });

  it("tell apart files of the same name by their folder", () => {
    renderTabs([shell], {
      fileTabs: {
        tabs: [
          { path: "api/index.ts", mode: "file", pinned: true },
          { path: "web/index.ts", mode: "file", pinned: true },
        ],
        active: null,
      },
    });

    expect(
      within(screen.getByRole("tablist", { name: "Tabs in feat" }))
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual(["zsh", "index.tsapi", "index.tsweb"]);
  });

  it("select and close", () => {
    const onSelectFileTab = vi.fn();
    const onCloseFileTab = vi.fn();
    const onSelectSession = vi.fn();
    renderTabs([shell], {
      fileTabs: files("file:README.md"),
      actions: { onSelectFileTab, onCloseFileTab, onSelectSession },
    });

    fireEvent.click(screen.getByRole("tab", { name: "app.ts (Working Tree)" }));
    fireEvent.click(screen.getByRole("button", { name: "Close README.md" }));
    fireEvent.click(screen.getByRole("tab", { name: "1 · zsh" }));
    expect(onSelectFileTab).toHaveBeenCalledWith("worktree:src/app.ts");
    expect(onCloseFileTab).toHaveBeenCalledWith("file:README.md");
    expect(onSelectSession).toHaveBeenCalledWith(selected, "s1");
  });
});

function renderTabs(...args: Parameters<typeof shellOf>) {
  return render(shellOf(...args));
}

function shellOf(
  sessions: Session[],
  {
    activeTab = {},
    platform = "linux",
    actions = {},
    agents: shown = agents,
    state = "ready",
    fileTabs,
    fileTab,
  }: {
    activeTab?: Record<string, Record<string, string>>;
    platform?: "mac" | "linux";
    actions?: Parameters<typeof Shell>[0]["actions"];
    agents?: typeof agents;
    state?: "ready" | "connecting";
    fileTabs?: PlaneFileTabs;
    fileTab?: FileTabPaneView;
  } = {},
) {
  const data = daemonData({ sessions, agents: shown, planes: listed([row("feat")]) });
  const hosts = hostsView({
    gateway: { hosts: [host("local")], error: undefined, hello: undefined },
    daemons: new Map([["local", state === "ready" ? data : undefined]]),
    filter: null,
  });
  const daemons = new Map([["local", daemonView(AsyncResult.success(data))]]);
  const active = activeTab.local?.feat ?? sessions[0]?.id ?? "";
  return (
    <Shell
      hosts={hosts}
      daemons={daemons}
      gatewayUrl={url}
      main={main}
      selected={selected}
      activeTab={activeTab}
      pane={paneView(data, active, false)}
      platform={platform}
      fileTabs={fileTabs}
      fileTab={fileTab}
      actions={actions}
    />
  );
}
