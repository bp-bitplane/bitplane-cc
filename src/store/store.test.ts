import { emit } from "@tauri-apps/api/event";
import {
  agent,
  ccSettings,
  createArgs,
  createInfo,
  flush,
  hubSnapshot,
  LOCAL,
  LOCAL_ID,
  mockBackend,
  onLocal,
  plane,
  planesModel,
  seed,
  session,
  sessionsById,
} from "../test/fixtures";
import { planeKey } from "./hosts";
import { activeFileTab, activeSession, fileTabsOf, sessionsOf, tabLabel } from "./selectors";
import {
  applyCreate,
  applyCreateLog,
  applySession,
  cancelCreate,
  closeActiveTab,
  closeFileTab,
  closeSession,
  connect,
  createPlane,
  cyclePlane,
  cycleTab,
  dismissCreate,
  followGitWatch,
  goToPlane,
  goToTab,
  loadUiState,
  openFileTab,
  openLauncher,
  openSession,
  pinFileTab,
  renameSession,
  requestCloseSession,
  resumeAgent,
  selectPlane,
  selectSession,
  sendInput,
  startNewSession,
  useStore,
  watchSourceControl,
  zoom,
} from "./store";

const state = () => useStore.getState();

describe("selecting planes", () => {
  it("opens the launcher when the plane has no tabs, and starts nothing by itself", async () => {
    const backend = mockBackend();
    seed({ planes: planesModel([plane("alpha")]) });
    selectPlane("alpha");
    await flush();
    expect(state().selectedPlaneId).toBe("alpha");
    expect(state().dialog).toEqual({ kind: "launcher", planeId: "alpha" });
    expect(backend.called("session_open")).toHaveLength(0);
  });

  it("opens the launcher in a draft plane too", () => {
    mockBackend();
    seed({ planes: planesModel([plane("scratch", "draft")]) });
    selectPlane("scratch");
    expect(state().dialog).toEqual({ kind: "launcher", planeId: "scratch" });
  });

  it.each(["gone", "creating"] as const)("never opens the launcher in a %s plane", (kind) => {
    mockBackend();
    seed({ planes: planesModel([plane("p", kind)]) });
    selectPlane("p");
    openLauncher("p");
    expect(state().dialog).toBeNull();
  });

  it("keeps existing tabs instead of opening the launcher", () => {
    mockBackend();
    seed({
      planes: planesModel([plane("alpha"), plane("beta")]),
      sessions: sessionsById(session(1, "alpha")),
      fileTabs: { beta: [{ planeId: "beta", path: "x.ts", mode: "file", pinned: true }] },
    });
    selectPlane("alpha");
    selectPlane("beta");
    expect(state().dialog).toBeNull();
  });

  it("shows the error when the root is missing", async () => {
    mockBackend({
      session_open: () => {
        throw "the plane root /planes/alpha no longer exists";
      },
    });
    seed({ planes: planesModel([plane("alpha")]), dialog: { kind: "launcher", planeId: "alpha" } });
    await startNewSession("alpha", null);
    expect(state().dialog).toBeNull();
    expect(state().notice).toContain("no longer exists");
  });

  it("cycles and jumps through the sidebar rows", () => {
    mockBackend();
    const rows = [plane("a"), plane("b"), plane("c")];
    seed({
      planes: planesModel(rows),
      sessions: sessionsById(session(1, "a"), session(2, "b"), session(3, "c")),
    });
    cyclePlane(1);
    expect(state().selectedPlaneId).toBe("a");
    cyclePlane(-1);
    expect(state().selectedPlaneId).toBe("c");
    goToPlane(2);
    expect(state().selectedPlaneId).toBe("b");
    goToPlane(9);
    expect(state().selectedPlaneId).toBe("b");
  });
});

describe("the launcher", () => {
  it("starts a terminal or an agent terminal of a kind and selects it", async () => {
    const backend = mockBackend({ session_open: () => session(7, "alpha") });
    seed({ planes: planesModel([plane("alpha")]), dialog: { kind: "launcher", planeId: "alpha" } });
    await startNewSession("alpha", null);
    await startNewSession("alpha", "claude");
    expect(backend.called("session_open").map((c) => c.args)).toEqual([
      { planeId: "alpha", agent: null },
      { planeId: "alpha", agent: { kind: "claude", resume: null, cwd: null } },
    ]);
    expect(state().activeTab.alpha).toBe(7);
    expect(state().dialog).toBeNull();
  });

  it("opens once the selected plane's last tab closes", () => {
    mockBackend();
    seed({
      planes: planesModel([plane("a")]),
      sessions: sessionsById(session(44, "a")),
      fileTabs: { a: [{ planeId: "a", path: "x.ts", mode: "file", pinned: true }] },
      selectedPlaneId: "a",
    });
    applySession({ id: 44, session: null });
    expect(state().dialog).toBeNull();
    closeFileTab("a", "file:x.ts");
    expect(state().dialog).toEqual({ kind: "launcher", planeId: "a" });
  });

  it("opens when the last session of the selected plane closes", () => {
    mockBackend();
    seed({
      planes: planesModel([plane("a")]),
      sessions: sessionsById(session(45, "a")),
      selectedPlaneId: "a",
    });
    applySession({ id: 45, session: null });
    expect(state().dialog).toEqual({ kind: "launcher", planeId: "a" });
  });

  it("stays shut for a plane in the background, and over another dialog", () => {
    mockBackend();
    seed({
      planes: planesModel([plane("a"), plane("b")]),
      sessions: sessionsById(session(41, "a"), session(42, "b"), session(43, "b")),
      selectedPlaneId: "b",
    });
    applySession({ id: 41, session: null });
    expect(state().dialog).toBeNull();
    useStore.setState({ dialog: { kind: "palette" } });
    applySession({ id: 42, session: null });
    applySession({ id: 43, session: null });
    expect(state().dialog).toEqual({ kind: "palette" });
  });
});

describe("event ordering", () => {
  it("doesn't revive a session that closed before session_open replied", async () => {
    mockBackend({
      session_open: () => {
        applySession({ id: 21, session: session(21, "alpha") });
        applySession({ id: 21, session: null });
        return session(21, "alpha");
      },
    });
    seed({ planes: planesModel([plane("alpha")]) });
    await openSession("alpha");
    expect(state().sessions[21]).toBeUndefined();
  });

  it("keeps a newer status than the session_open reply", async () => {
    const exited = session(22, "alpha", { status: { kind: "exited", code: 2 } });
    mockBackend({
      session_open: () => {
        applySession({ id: 22, session: exited });
        return session(22, "alpha");
      },
    });
    seed({ planes: planesModel([plane("alpha")]) });
    await openSession("alpha");
    expect(state().sessions[22]).toEqual(exited);
  });
});

describe("creating a plane", () => {
  it("selects the plane without opening a shell in it", async () => {
    const backend = mockBackend();
    seed({ planes: planesModel([]) });
    await createPlane(LOCAL, createArgs("feat"));
    await flush();
    expect(state().selectedPlaneId).toBe(planeKey(LOCAL, "feat"));
    expect(backend.called("plane_create")[0]?.args).toEqual({
      host: LOCAL,
      args: createArgs("feat"),
    });
    expect(backend.called("session_open")).toHaveLength(0);
  });
});

describe("tabs", () => {
  beforeEach(() => {
    mockBackend();
    seed({
      planes: planesModel([plane("a")]),
      sessions: sessionsById(session(1, "a"), session(5, "a"), session(9, "a")),
      selectedPlaneId: "a",
      activeTab: { a: 5 },
    });
  });

  it("are numbered by position", () => {
    const labels = sessionsOf(state(), "a").map((s, i) => tabLabel(s, i + 1));
    expect(labels).toEqual(["1 · zsh", "2 · zsh", "3 · zsh"]);
  });

  it("cycle with wrap-around and jump by position", () => {
    cycleTab(1);
    expect(activeSession(state(), "a")?.id).toBe(9);
    cycleTab(1);
    expect(activeSession(state(), "a")?.id).toBe(1);
    goToTab(3);
    expect(activeSession(state(), "a")?.id).toBe(9);
  });

  it("hand focus to the neighbour when the active one closes", () => {
    applySession({ id: 5, session: null });
    expect(state().activeTab.a).toBe(9);
    expect(sessionsOf(state(), "a").map((s) => s.id)).toEqual([1, 9]);
    applySession({ id: 9, session: null });
    expect(state().activeTab.a).toBe(1);
    applySession({ id: 1, session: null });
    expect(state().activeTab.a).toBeUndefined();
  });
});

describe("File tabs", () => {
  beforeEach(() => {
    mockBackend();
    seed({
      planes: planesModel([plane("a"), plane("b")]),
      sessions: sessionsById(session(1, "a"), session(2, "a")),
      selectedPlaneId: "b",
      activeTab: { a: 1 },
    });
  });

  const keys = () =>
    fileTabsOf(state(), "a").map((t) => `${t.mode}:${t.path}${t.pinned ? "!" : ""}`);

  it("open as the active Tab of their plane and select it", () => {
    openFileTab("a", "src/foo.ts", "worktree");
    expect(state().selectedPlaneId).toBe("a");
    expect(state().activeTab.a).toBe("worktree:src/foo.ts");
    expect(activeSession(state(), "a")).toBeUndefined();
    expect(activeFileTab(state(), "a")).toEqual({
      planeId: "a",
      path: "src/foo.ts",
      mode: "worktree",
      pinned: false,
    });
  });

  it("focus an open one instead of opening it twice", () => {
    openFileTab("a", "src/foo.ts", "index");
    pinFileTab("a", "index:src/foo.ts");
    openFileTab("a", "src/bar.ts", "file");
    openFileTab("a", "src/foo.ts", "index");
    expect(keys()).toEqual(["index:src/foo.ts!", "file:src/bar.ts"]);
    expect(state().activeTab.a).toBe("index:src/foo.ts");
  });

  it("tell modes of one path apart", () => {
    openFileTab("a", "src/foo.ts", "index");
    pinFileTab("a", "index:src/foo.ts");
    openFileTab("a", "src/foo.ts", "worktree");
    expect(keys()).toEqual(["index:src/foo.ts!", "worktree:src/foo.ts"]);
  });

  it("replace the preview in place until pinned", () => {
    openFileTab("a", "one.ts", "file");
    openFileTab("a", "two.ts", "file");
    expect(keys()).toEqual(["file:two.ts"]);
    pinFileTab("a", "file:two.ts");
    openFileTab("a", "three.ts", "file");
    expect(keys()).toEqual(["file:two.ts!", "file:three.ts"]);
  });

  it("keep one preview per plane", () => {
    openFileTab("a", "one.ts", "file");
    openFileTab("b", "two.ts", "file");
    expect(keys()).toEqual(["file:one.ts"]);
    expect(fileTabsOf(state(), "b").map((t) => t.path)).toEqual(["two.ts"]);
  });

  it("cycle after the Session tabs", () => {
    openFileTab("a", "one.ts", "file");
    cycleTab(1);
    expect(activeSession(state(), "a")?.id).toBe(1);
    cycleTab(-1);
    expect(state().activeTab.a).toBe("file:one.ts");
    cycleTab(-1);
    expect(state().activeTab.a).toBe(2);
  });

  it("leave ⌘1…9 to sessions", () => {
    openFileTab("a", "one.ts", "file");
    goToTab(3);
    expect(state().activeTab.a).toBe("file:one.ts");
    goToTab(2);
    expect(state().activeTab.a).toBe(2);
  });

  it("close and hand focus to the neighbour", () => {
    openFileTab("a", "one.ts", "file");
    pinFileTab("a", "file:one.ts");
    openFileTab("a", "two.ts", "file");
    closeFileTab("a", "file:two.ts");
    expect(state().activeTab.a).toBe("file:one.ts");
    closeActiveTab();
    expect(keys()).toEqual([]);
    expect(state().activeTab.a).toBe(2);
  });

  it("take focus when the last session closes", () => {
    openFileTab("a", "one.ts", "file");
    selectSession("a", 1);
    applySession({ id: 1, session: null });
    applySession({ id: 2, session: null });
    expect(state().activeTab.a).toBe("file:one.ts");
  });

  it("let ⌘W close the active session too", async () => {
    const backend = mockBackend({ session_busy: () => ({ busy: false, processName: null }) });
    openFileTab("a", "one.ts", "file");
    selectSession("a", 2);
    closeActiveTab();
    await flush();
    expect(backend.called("session_close")[0]?.args).toEqual({ id: 2 });
    expect(keys()).toEqual(["file:one.ts"]);
  });
});

describe("the git watch", () => {
  const targets = (backend: ReturnType<typeof mockBackend>) =>
    backend.called("plane_git_watch").map((c) => c.args.target);

  it("follows the shown plane's File tabs and Source control", () => {
    const backend = mockBackend();
    seed({ planes: planesModel([plane("a"), plane("b")]), selectedPlaneId: "a" });
    const stop = followGitWatch();
    openFileTab("a", "web/x.ts", "worktree");
    pinFileTab("a", "worktree:web/x.ts");
    openFileTab("a", "web/x.ts", "index");
    openFileTab("a", "plane.toml", "file");
    const stopSourceControl = watchSourceControl("a");
    stopSourceControl();
    closeFileTab("a", "worktree:web/x.ts");
    closeFileTab("a", "file:plane.toml");
    stop();
    expect(targets(backend)).toEqual([
      { planeId: "a", sourceControl: false, fileTabs: ["web/x.ts"] },
      { planeId: "a", sourceControl: false, fileTabs: ["web/x.ts", "plane.toml"] },
      { planeId: "a", sourceControl: true, fileTabs: ["web/x.ts", "plane.toml"] },
      { planeId: "a", sourceControl: false, fileTabs: ["web/x.ts", "plane.toml"] },
      { planeId: "a", sourceControl: false, fileTabs: ["plane.toml"] },
      null,
    ]);
  });

  it("drops another plane's File tabs when the selection moves", () => {
    const backend = mockBackend();
    seed({ planes: planesModel([plane("a"), plane("b")]), selectedPlaneId: "a" });
    const stop = followGitWatch();
    openFileTab("a", "x.ts", "file");
    useStore.setState({ selectedPlaneId: "b" });
    stop();
    expect(targets(backend)).toEqual([
      { planeId: "a", sourceControl: false, fileTabs: ["x.ts"] },
      null,
    ]);
  });
});

describe("closing sessions", () => {
  it("closes an idle shell straight away", async () => {
    const backend = mockBackend({ session_busy: () => ({ busy: false, processName: null }) });
    seed({ sessions: sessionsById(session(1, "a")), selectedPlaneId: "a" });
    await requestCloseSession();
    expect(backend.called("session_close")[0]?.args).toEqual({ id: 1 });
  });

  it("asks first when a program is running", async () => {
    const backend = mockBackend({ session_busy: () => ({ busy: true, processName: "vim" }) });
    seed({ sessions: sessionsById(session(1, "a")), selectedPlaneId: "a" });
    await requestCloseSession(1);
    expect(backend.called("session_close")).toHaveLength(0);
    expect(state().dialog).toEqual({ kind: "confirmClose", sessionId: 1, processName: "vim" });
  });

  it("doesn't ask for an exited session", async () => {
    const backend = mockBackend();
    seed({ sessions: sessionsById(session(1, "a", { status: { kind: "exited", code: 1 } })) });
    await requestCloseSession(1);
    expect(backend.called("session_busy")).toHaveLength(0);
    expect(backend.called("session_close")).toHaveLength(1);
  });
});

describe("renaming sessions", () => {
  it("sends the trimmed name, and clears it when blank", async () => {
    const backend = mockBackend({
      session_rename: (args) => session(1, "a", { name: (args.name as string | null) ?? null }),
    });
    seed({ sessions: sessionsById(session(1, "a")) });
    await renameSession(1, "  build ");
    expect(state().sessions[1]?.name).toBe("build");
    await renameSession(1, "   ");
    expect(backend.called("session_rename").map((c) => c.args)).toEqual([
      { id: 1, name: "build" },
      { id: 1, name: null },
    ]);
    expect(state().sessions[1]?.name).toBeNull();
  });

  it("shows why a rename or close failed", async () => {
    mockBackend({
      session_rename: () => {
        throw "the session daemon isn't connected";
      },
      session_close: () => {
        throw "no session k1";
      },
    });
    seed({ sessions: sessionsById(session(1, "a")) });
    await renameSession(1, "build");
    expect(state().notice).toBe("the session daemon isn't connected");
    await closeSession(1);
    expect(state().notice).toBe("no session k1");
  });
});

describe("create outcomes", () => {
  it("selects the new plane and opens the launcher on success", async () => {
    const backend = mockBackend();
    seed({ creates: { feat: createInfo("feat") } });
    applyCreate({
      job: "job-feat",
      id: "feat",
      create: createInfo("feat", { status: { kind: "succeeded" } }),
    });
    await flush();
    expect(backend.called("plane_create_dismiss")[0]?.args).toEqual({ job: "job-feat" });
    expect(state().selectedPlaneId).toBe("feat");
    expect(state().dialog).toEqual({ kind: "launcher", planeId: "feat" });
  });

  it("keeps the log and shows the banner when a script failed", async () => {
    const backend = mockBackend();
    seed({ creates: { feat: createInfo("feat") } });
    applyCreate({
      job: "job-feat",
      id: "feat",
      create: createInfo("feat", { status: { kind: "scriptFailed" } }),
    });
    await flush();
    expect(state().scriptFailed.feat).toBe(true);
    expect(backend.called("plane_create_dismiss")).toHaveLength(0);
    expect(state().dialog).toEqual({ kind: "launcher", planeId: "feat" });
  });

  it("reopens the dialog with the entries when nothing was created", async () => {
    mockBackend();
    const envelope = {
      error: "create_aborted",
      code: 1,
      message: "a worktree failed",
      problems: [],
      remedy: null,
    };
    seed({ creates: { feat: createInfo("feat") }, selectedPlaneId: "feat" });
    applyCreate({
      job: "job-feat",
      id: "feat",
      create: createInfo("feat", {
        status: { kind: "nothingCreated", envelope, retryable: false },
        log: "git said no",
      }),
    });
    await flush();
    expect(state().selectedPlaneId).toBeNull();
    expect(state().dialog).toEqual({
      kind: "create",
      initial: createArgs("feat"),
      failure: { envelope, log: "git said no", retryable: false },
      duplicateOf: null,
      host: null,
    });
  });

  it("reopens a failed duplicate still duplicating its source", async () => {
    mockBackend();
    seed({ planes: planesModel([]) });
    const feat = planeKey(LOCAL, "feat");
    await createPlane(LOCAL, createArgs("feat"), "alpha");
    applyCreate({
      job: "job-feat",
      id: feat,
      create: createInfo(feat, { job: "job-feat", args: createArgs("feat") }),
    });
    applyCreate({
      job: "job-feat",
      id: feat,
      create: createInfo(feat, {
        job: "job-feat",
        args: createArgs("feat"),
        status: { kind: "nothingCreated", envelope: null, retryable: true },
      }),
    });
    await flush();
    expect(state().dialog).toMatchObject({
      kind: "create",
      duplicateOf: "alpha",
      host: LOCAL,
      initial: createArgs("feat"),
    });
    expect(state().duplicates).toEqual({});
  });

  it("reacts only to the transition out of running", async () => {
    const backend = mockBackend();
    seed({ creates: { feat: createInfo("feat", { status: { kind: "succeeded" } }) } });
    applyCreate({
      job: "job-feat",
      id: "feat",
      create: createInfo("feat", { status: { kind: "succeeded" } }),
    });
    await flush();
    expect(backend.calls).toHaveLength(0);
  });
});

describe("creates from the daemon's jobs", () => {
  it("appends live log lines to the plane's current job only", () => {
    seed({ creates: { feat: createInfo("feat", { log: "fetching" }) } });
    applyCreateLog({ job: "job-feat", id: "feat", text: "adding\nworktrees" });
    applyCreateLog({ job: "job-old", id: "feat", text: "stale" });
    expect(state().creates.feat?.log).toBe("fetching\nadding\nworktrees");
  });

  it("keeps the newest job when a plane has several", () => {
    const current = createInfo("feat", { job: "j2", startedAt: 2 });
    seed({ creates: { feat: current } });
    applyCreate({ job: "j1", id: "feat", create: createInfo("feat", { job: "j1", startedAt: 1 }) });
    applyCreate({ job: "j1", id: "feat", create: null });
    expect(state().creates.feat).toEqual(current);
    applyCreate({ job: "j2", id: "feat", create: null });
    expect(state().creates.feat).toBeUndefined();
  });

  it("shows a create still running after a relaunch, with its log and starter", async () => {
    mockBackend({
      snapshot: () =>
        hubSnapshot({
          planes: planesModel([plane("feat", "creating")]),
          sessions: [],
          agents: [],
          agentKinds: [],
          creates: [
            createInfo("feat", {
              job: "j1",
              startedAt: 1,
              status: { kind: "nothingCreated", envelope: null, retryable: false },
            }),
            createInfo("feat", {
              job: "j2",
              startedAt: 2,
              args: null,
              phase: "addingWorktrees",
              log: "fetching api",
              startedBy: "bitplane-cc 0.1.0",
            }),
          ],
        }),
    });
    const stop = await connect();
    expect(state().creates.feat).toMatchObject({
      job: "j2",
      phase: "addingWorktrees",
      log: "fetching api",
      startedBy: "bitplane-cc 0.1.0",
    });
    stop();
  });

  it("reopens the dialog with the plane's id for a create started before a relaunch", async () => {
    mockBackend();
    seed({ creates: { feat: createInfo("feat", { args: null }) } });
    applyCreate({
      job: "job-feat",
      id: "feat",
      create: createInfo("feat", {
        args: null,
        status: { kind: "nothingCreated", envelope: null, retryable: false },
      }),
    });
    await flush();
    expect(state().dialog).toMatchObject({
      kind: "create",
      initial: { id: "feat", branch: "", members: [] },
    });
  });

  it("cancels and dismisses by job", async () => {
    const backend = mockBackend();
    seed({ creates: { feat: createInfo("feat") } });
    await cancelCreate("feat");
    await dismissCreate("feat");
    expect(backend.called("plane_create_cancel")[0]?.args).toEqual({ job: "job-feat" });
    expect(backend.called("plane_create_dismiss")[0]?.args).toEqual({ job: "job-feat" });
  });
});

describe("restoring", () => {
  it("maps saved tabs back to the restored sessions by key", () => {
    seed({
      sessions: sessionsById(session(1, "alpha"), session(2, "alpha", { key: "k-two" })),
      activeTab: { alpha: 1 },
    });
    loadUiState(
      JSON.stringify({
        selectedPlaneId: "alpha",
        activeTab: { alpha: "k-two", beta: "k-unknown" },
        collapsed: { beta: true },
        fontSize: 99,
      }),
    );
    expect(state().selectedPlaneId).toBe("alpha");
    expect(state().activeTab).toEqual({ alpha: 2 });
    expect(state().collapsed).toEqual({ beta: true });
    expect(state().fontSize).toBe(32);
  });

  it("puts planes saved before hosts existed on cc's own local host", () => {
    const alpha = planeKey(LOCAL, "alpha");
    seed({
      ...onLocal(),
      sessions: sessionsById(session(1, alpha, { key: "k-one" })),
    });
    loadUiState(
      JSON.stringify({
        selectedPlaneId: "alpha",
        activeTab: { alpha: "k-one" },
        collapsed: { beta: true },
      }),
    );
    expect(state().selectedPlaneId).toBe(alpha);
    expect(state().activeTab).toEqual({ [alpha]: 1 });
    expect(state().collapsed).toEqual({ [planeKey(LOCAL, "beta")]: true });
  });

  it("ignores a missing or garbled UI state", () => {
    seed({ activeTab: { alpha: 1 }, fontSize: 14 });
    loadUiState(null);
    loadUiState("{ torn");
    loadUiState("[]");
    expect(state().activeTab).toEqual({ alpha: 1 });
    expect(state().fontSize).toBe(14);
  });
});

it("zooms within bounds and resets to 12 px", () => {
  seed();
  zoom(1);
  zoom(1);
  expect(state().fontSize).toBe(14);
  for (let i = 0; i < 40; i++) zoom(-1);
  expect(state().fontSize).toBe(8);
  zoom(0);
  expect(state().fontSize).toBe(12);
});

describe("the session daemon", () => {
  it("loads its status on connect and follows changes", async () => {
    mockBackend({
      snapshot: () =>
        hubSnapshot({
          planes: planesModel([]),
          sessions: [],
          agents: [],
          agentKinds: [],
          creates: [],
          daemon: {
            kind: "failed",
            message: "timed out",
            log: "/s/sessiond.log",
            daemonRestart: false,
            gateway: false,
          },
        }),
    });
    const stop = await connect();
    expect(state().daemons[LOCAL_ID]).toEqual({
      kind: "failed",
      message: "timed out",
      log: "/s/sessiond.log",
      daemonRestart: false,
      gateway: false,
    });

    const connected = {
      kind: "connected",
      version: "0.1.0",
      instance: "i1",
      restarted: false,
      modules: [],
    };
    await emit("daemon-changed", { host: LOCAL, status: connected });
    await flush();
    expect(state().daemons[LOCAL_ID]).toEqual(connected);
    stop();
  });
});

describe("terminal input", () => {
  it("is dropped while the daemon restarts", async () => {
    const backend = mockBackend();
    const tab = { planes: planesModel([plane("a")]), sessions: sessionsById(session(1, "a")) };
    seed({ ...tab, ...onLocal({ kind: "restarting" }) });
    sendInput(1, "ls\r");
    seed(tab);
    sendInput(1, "pwd\r");
    await flush();
    expect(backend.called("pty_write")).toHaveLength(1);
  });
});

describe("cc's settings", () => {
  afterEach(() => document.documentElement.removeAttribute("style"));

  it("applies the accent cc starts with and one saved in another window", async () => {
    mockBackend({
      snapshot: () =>
        hubSnapshot({
          planes: planesModel([]),
          sessions: [],
          agents: [],
          agentKinds: [],
          creates: [],
        }),
      cc_settings: () => ccSettings({ accent: "#7c8cff" }),
    });
    const stop = await connect();
    expect(document.documentElement.style.getPropertyValue("--custom-primary-dark")).toBe(
      "#7c8cff",
    );

    await emit("cc-settings-changed", ccSettings({ accent: "#e05cc0" }));
    await flush();
    expect(document.documentElement.style.getPropertyValue("--custom-primary-dark")).toBe(
      "#e05cc0",
    );
    expect(state().cc?.accent).toBe("#e05cc0");
    stop();
  });
});

describe("agents", () => {
  it("loads them and their kinds with the snapshot and follows their changes", async () => {
    mockBackend({
      snapshot: () =>
        hubSnapshot({
          planes: planesModel([]),
          sessions: [],
          agents: [agent("a1", "key-1")],
          agentKinds: [{ kind: "claude", available: true, error: null }],
          creates: [],
        }),
    });
    const stop = await connect();
    expect(state().agents.a1?.state).toEqual({ kind: "idle" });
    expect(state().agentKinds[LOCAL_ID]).toEqual([
      { kind: "claude", available: true, error: null },
    ]);

    const missing = { kind: "claude", available: false, error: "claude not found on PATH" };
    await emit("agent-kinds-changed", { host: LOCAL, kinds: [missing] });
    await flush();
    expect(state().agentKinds[LOCAL_ID]).toEqual([missing]);

    await emit("agent-changed", {
      agentSession: "a1",
      agent: agent("a1", "key-1", { state: { kind: "busy" } }),
    });
    await flush();
    expect(state().agents.a1?.state).toEqual({ kind: "busy" });
    await emit("agent-changed", { agentSession: "a1", agent: null });
    await flush();
    expect(state().agents).toEqual({});
    stop();
  });

  it("resumes an agent session in a new session of its plane", async () => {
    const backend = mockBackend({ session_open: () => session(3, "alpha") });
    const a1 = agent("a1", null, { state: { kind: "exited" }, cwd: "/planes/alpha/api" });
    seed({ planes: planesModel([plane("alpha")]), agents: { a1 } });
    await resumeAgent(a1, "alpha");
    expect(backend.called("session_open")[0]?.args).toEqual({
      planeId: "alpha",
      agent: { kind: "claude", resume: "a1", cwd: "/planes/alpha/api" },
    });
    expect(state().activeTab.alpha).toBe(3);
  });

  it("shows the tab of an agent session that is already running", async () => {
    const backend = mockBackend();
    seed({
      planes: planesModel([plane("alpha"), plane("beta")]),
      sessions: sessionsById(session(1, "alpha"), session(2, "beta")),
      agents: { a1: agent("a1", "key-2", { state: { kind: "busy" } }) },
      selectedPlaneId: "alpha",
    });
    await resumeAgent(agent("a1", null, { state: { kind: "exited" } }), "alpha");
    expect(backend.called("session_open")).toHaveLength(0);
    expect(state().selectedPlaneId).toBe("beta");
    expect(state().activeTab.beta).toBe(2);
  });

  it("shows where it runs when the daemon refuses a second resume", async () => {
    mockBackend({
      session_open: () => {
        useStore.setState({ agents: { a1: agent("a1", "key-2", { state: { kind: "busy" } }) } });
        throw {
          code: "agentLive",
          message: "that agent session is already running in another session",
        };
      },
    });
    seed({
      planes: planesModel([plane("alpha"), plane("beta")]),
      sessions: sessionsById(session(1, "alpha"), session(2, "beta")),
      agents: { a1: agent("a1", null, { state: { kind: "exited" } }) },
    });
    await resumeAgent(agent("a1", null, { state: { kind: "exited" } }), "alpha");
    expect(state().activeTab.beta).toBe(2);
    expect(state().notice).toBe("That agent session is already running in this tab.");
  });

  it("shows any other error of a resume as it is", async () => {
    mockBackend({
      session_open: () => {
        useStore.setState({ agents: { a1: agent("a1", "key-2", { state: { kind: "busy" } }) } });
        throw { code: "other", message: "the daemon is not running" };
      },
    });
    seed({
      planes: planesModel([plane("alpha"), plane("beta")]),
      sessions: sessionsById(session(1, "alpha"), session(2, "beta")),
      agents: { a1: agent("a1", null, { state: { kind: "exited" } }) },
      selectedPlaneId: "alpha",
    });
    await resumeAgent(agent("a1", null, { state: { kind: "exited" } }), "alpha");
    expect(state().selectedPlaneId).toBe("alpha");
    expect(state().notice).toBe("the daemon is not running");
  });
});
