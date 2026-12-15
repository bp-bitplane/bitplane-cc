import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { applySession, useStore } from "../store/store";
import {
  agent,
  flush,
  LOCAL_ID,
  mockBackend,
  onLocal,
  plane,
  planesModel,
  seed,
  session,
  sessionsById,
} from "../test/fixtures";
import { Sidebar } from "./Sidebar";

const menu = vi.hoisted(() => ({
  items: [] as { text: string; action: () => void }[],
  popup: vi.fn(),
}));

vi.mock("@tauri-apps/api/menu", () => ({
  MenuItem: {
    new: async (item: (typeof menu.items)[number]) => item,
  },
  Menu: {
    new: async (options: { items: typeof menu.items }) => {
      menu.items = options.items;
      return { popup: menu.popup };
    },
  },
}));

const rows = [
  plane("alpha", "plane", ["member_worktree_missing"]),
  plane("beta"),
  plane("old", "gone"),
  plane("scratch", "draft"),
];

describe("Sidebar", () => {
  beforeEach(() => {
    seed({
      planes: planesModel(rows),
      sessions: sessionsById(
        session(1, "alpha", { title: "claude" }),
        session(2, "alpha"),
        session(3, "old"),
      ),
      selectedPlaneId: "alpha",
      activeTab: { alpha: 2 },
    });
  });

  it("lists planes with their badges", () => {
    mockBackend();
    render(<Sidebar />);
    const nav = screen.getByRole("navigation", { name: "Planes" });
    expect(within(nav).getByRole("button", { name: /^alpha/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(within(nav).getByRole("img", { name: "findings" })).toBeInTheDocument();
    expect(within(nav).getByText("gone")).toBeInTheDocument();
    expect(within(nav).getByText("draft")).toBeInTheDocument();
  });

  it("nests sessions under expanded planes, labelled like tabs", () => {
    mockBackend();
    render(<Sidebar />);
    expect(screen.getByRole("button", { name: "1 · claude" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2 · zsh" })).toBeInTheDocument();
  });

  it("shows the session count only while collapsed", async () => {
    mockBackend();
    render(<Sidebar />);
    await userEvent.click(screen.getByRole("button", { name: "Collapse alpha" }));
    expect(screen.queryByRole("button", { name: "1 · claude" })).not.toBeInTheDocument();
    expect(screen.getByTitle("2 open sessions")).toBeInTheDocument();
    expect(useStore.getState().selectedPlaneId).toBe("alpha");
  });

  it("collapses and expands everything", async () => {
    mockBackend();
    render(<Sidebar />);
    await userEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.queryByRole("button", { name: /^\d · zsh$/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(screen.getAllByRole("button", { name: /^\d · zsh$/ })).toHaveLength(2);
  });

  it("selects a session and its plane", async () => {
    mockBackend();
    render(<Sidebar />);
    await userEvent.click(screen.getByRole("button", { name: "1 · zsh" }));
    expect(useStore.getState().selectedPlaneId).toBe("old");
    expect(useStore.getState().activeTab.old).toBe(3);
  });

  it("opens the launcher when selecting a plane without any session", async () => {
    const backend = mockBackend();
    render(<Sidebar />);
    await userEvent.click(screen.getByRole("button", { name: "beta" }));
    await flush();
    expect(useStore.getState().dialog).toEqual({ kind: "launcher", planeId: "beta" });
    expect(backend.called("session_open")).toHaveLength(0);
  });

  it("leaves the header's left side to the macOS traffic lights", () => {
    mockBackend();
    render(<Sidebar />);
    expect(within(screen.getByRole("banner")).queryByText("Planes")).not.toBeInTheDocument();
  });

  it("switches between the Planes and Recent tabs, hiding Expand and Collapse all on Recent", async () => {
    mockBackend();
    render(<Sidebar />);
    expect(screen.getByRole("tab", { name: "Planes" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("tab", { name: "Recent" }));
    expect(useStore.getState().sidebarView).toBe("recent");
    expect(screen.getByRole("navigation", { name: "Recent sessions" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Expand all" })).toBeNull();
  });

  it("refreshes from the header button", async () => {
    const backend = mockBackend();
    render(<Sidebar />);
    await userEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect(backend.called("refresh")).toHaveLength(1);
  });

  it("puts the planes directory in Refresh's tooltip and shows the environment warning", () => {
    mockBackend();
    seed({ planes: planesModel([], { envWarning: "Couldn't read your shell environment" }) });
    render(<Sidebar />);
    expect(screen.getByRole("button", { name: /Refresh/ }).getAttribute("title")).toMatch(
      /\/planes/,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't read your shell environment");
  });

  it("opens Settings from the header gear", async () => {
    mockBackend();
    seed({ planes: planesModel([]), ...onLocal() });
    render(<Sidebar />);
    expect(screen.queryByRole("button", { name: "Session daemon info" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Settings (⌘,)" }));
    expect(useStore.getState().settingsPage).toBe(LOCAL_ID);
  });

  describe("context menu", () => {
    beforeEach(() => {
      menu.popup.mockClear();
    });

    it("duplicates a plane", async () => {
      mockBackend();
      render(<Sidebar />);
      fireEvent.contextMenu(screen.getByRole("button", { name: /^beta/ }));
      await flush();
      expect(menu.popup).toHaveBeenCalledOnce();
      expect(menu.items.map((item) => item.text)).toEqual(["Duplicate plane…"]);
      menu.items[0]?.action();
      expect(useStore.getState().dialog).toMatchObject({ kind: "create", duplicateOf: "beta" });
      expect(useStore.getState().selectedPlaneId).toBe("alpha");

      fireEvent.contextMenu(screen.getByRole("button", { name: /^alpha/ }));
      await flush();
      menu.items[0]?.action();
      expect(useStore.getState().dialog).toMatchObject({ duplicateOf: "alpha" });
    });

    it("is not offered for drafts or gone planes", async () => {
      mockBackend();
      render(<Sidebar />);
      fireEvent.contextMenu(screen.getByRole("button", { name: /^scratch/ }));
      fireEvent.contextMenu(screen.getByRole("button", { name: /^old/ }));
      await flush();
      expect(menu.popup).not.toHaveBeenCalled();
    });
  });

  it("resizes by dragging and from the keyboard, within bounds", () => {
    render(<Sidebar />);
    const handle = screen.getByRole("separator", { name: "Resize sidebar" });
    handle.setPointerCapture = () => undefined;
    fireEvent.pointerDown(handle, { clientX: 270, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 320, pointerId: 1 });
    expect(useStore.getState().sidebarWidth).toBe(320);
    fireEvent.pointerMove(handle, { clientX: 2000, pointerId: 1 });
    expect(useStore.getState().sidebarWidth).toBe(480);
    fireEvent.pointerUp(handle, { pointerId: 1 });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(useStore.getState().sidebarWidth).toBe(464);
  });
});

describe("Sidebar sessions", () => {
  it("show their kind, agent state and ⌘ number like their tabs", () => {
    mockBackend();
    seed({
      planes: planesModel([plane("a"), plane("b")]),
      sessions: sessionsById(
        session(1, "a"),
        session(2, "a", { agent: "claude", name: "review", title: "✳ Claude Code" }),
        session(3, "b", { agent: "claude" }),
      ),
      agents: { now: agent("now", "key-2", { state: { kind: "busy" } }) },
      selectedPlaneId: "a",
    });
    const { container } = render(<Sidebar />);
    const kinds = () =>
      [...container.querySelectorAll("[data-kind]")].map((icon) => icon.getAttribute("data-kind"));
    expect(kinds()).toEqual(["terminal", "claude", "claude"]);
    expect(screen.getByRole("img", { name: "Agent busy" })).toBeInTheDocument();
    const named = screen.getByRole("button", { name: "2 · review" });
    expect(named).toHaveTextContent("review✳ Claude Code");

    fireEvent.keyDown(window, { key: "Meta", code: "MetaLeft", metaKey: true });
    expect(kinds()).toEqual(["claude"]);
    expect(named.previousElementSibling).toHaveTextContent("2");

    fireEvent.keyUp(window, { key: "Meta", code: "MetaLeft", metaKey: false });
    expect(kinds()).toEqual(["terminal", "claude", "claude"]);
  });
});

describe("Sidebar recent sessions", () => {
  const now = Date.now();
  const titles = () =>
    within(screen.getByRole("navigation", { name: "Recent sessions" }))
      .getAllByRole("button", { name: /^[a-z]+$/ })
      .map((row) => row.textContent);

  beforeEach(() => {
    seed({
      planes: planesModel([plane("a"), plane("b")]),
      sessions: sessionsById(
        session(1, "a", { name: "older", lastActiveAt: now - 3 * 3_600_000 }),
        session(2, "b", { name: "latest", lastActiveAt: now - 5 * 60_000 }),
        session(3, "a", { name: "unknown", lastActiveAt: 0 }),
      ),
      selectedPlaneId: "a",
      activeTab: { a: 1 },
      sidebarView: "recent",
    });
  });

  it("lists every session by its last reply, with its plane and how long ago; an unknown time last", () => {
    mockBackend();
    render(<Sidebar />);
    expect(titles()).toEqual(["blatest", "aolder", "aunknown"]);
    const nav = screen.getByRole("navigation", { name: "Recent sessions" });
    expect(within(nav).getByText("5m")).toBeInTheDocument();
    expect(within(nav).getByText("3h")).toBeInTheDocument();
  });

  it("selects the session and its plane", async () => {
    mockBackend();
    render(<Sidebar />);
    await userEvent.click(screen.getByRole("button", { name: "latest" }));
    expect(useStore.getState().selectedPlaneId).toBe("b");
    expect(useStore.getState().activeTab.b).toBe(2);
  });

  it("holds its order while the pointer is over it", () => {
    mockBackend();
    render(<Sidebar />);
    const nav = screen.getByRole("navigation", { name: "Recent sessions" });
    const list = nav.firstElementChild as HTMLElement;
    fireEvent.pointerEnter(list);
    act(() =>
      applySession({ id: 1, session: session(1, "a", { name: "older", lastActiveAt: now }) }),
    );
    expect(titles()).toEqual(["blatest", "aolder", "aunknown"]);
    fireEvent.pointerLeave(list);
    expect(titles()).toEqual(["aolder", "blatest", "aunknown"]);
  });
});

describe("Sidebar recent session groups", () => {
  const now = new Date(2026, 11, 15, 14, 30).getTime();
  const minutes = (n: number) => now - n * 60_000;
  const outline = () =>
    Array.from(
      screen
        .getByRole("navigation", { name: "Recent sessions" })
        .querySelectorAll("h3, button[aria-label]"),
    )
      .filter((el) => el.tagName === "H3" || /^[a-z]+$/.test(el.getAttribute("aria-label") ?? ""))
      .map((el) => (el.tagName === "H3" ? `# ${el.textContent}` : el.getAttribute("aria-label")));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    seed({
      planes: planesModel([plane("a")]),
      sessions: sessionsById(
        session(1, "a", { name: "fresh", lastActiveAt: minutes(5) }),
        session(2, "a", { name: "morning", lastActiveAt: minutes(5 * 60) }),
        session(3, "a", { name: "monday", lastActiveAt: minutes(24 * 60) }),
        session(4, "a", { name: "older", lastActiveAt: minutes(9 * 24 * 60) }),
        session(5, "a", { name: "unknown", lastActiveAt: 0 }),
      ),
      sidebarView: "recent",
    });
  });

  afterEach(() => vi.useRealTimers());

  it("labels each group of sessions by when they replied, leaving out empty groups", () => {
    mockBackend();
    render(<Sidebar />);
    expect(outline()).toEqual([
      "# This hour",
      "fresh",
      "# Today",
      "morning",
      "# Yesterday",
      "monday",
      "# Older",
      "older",
      "# No reply yet",
      "unknown",
    ]);
  });

  it("keeps each row in its group while the pointer is over the list", () => {
    mockBackend();
    render(<Sidebar />);
    const list = screen.getByRole("navigation", { name: "Recent sessions" })
      .firstElementChild as HTMLElement;
    fireEvent.pointerEnter(list);
    act(() =>
      applySession({ id: 4, session: session(4, "a", { name: "older", lastActiveAt: now }) }),
    );
    expect(outline()).toContain("# Older");
    fireEvent.pointerLeave(list);
    expect(outline().slice(0, 3)).toEqual(["# This hour", "older", "fresh"]);
    expect(outline()).not.toContain("# Older");
  });
});
