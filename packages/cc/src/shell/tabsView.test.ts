import { agent, daemonData, session } from "../test/daemonData";
import type { DaemonView, PlaneView } from "./daemonView";
import { activeAfterClosing, activeTabOf, paneView, tabAfter } from "./tabsView";

const tab = (id: string, seq: number) => ({
  id,
  label: id,
  name: null,
  program: "shell",
  kind: null,
  seq,
  lastActiveAt: 0,
});
const plane: PlaneView = {
  id: "feat",
  root: "/planes/feat",
  plane: "feat",
  kind: "ready",
  findings: [],
  members: [],
  tabs: [tab("s1", 1), tab("s2", 2), tab("s3", 3)],
};
const daemon: DaemonView = { planes: [plane], kinds: [], agents: [] };

describe("activeTabOf", () => {
  it("is the tab last active in the plane", () => {
    expect(activeTabOf(plane, "s2")?.id).toBe("s2");
  });

  it("falls back to the first tab when none was active, or it closed", () => {
    expect(activeTabOf(plane, undefined)?.id).toBe("s1");
    expect(activeTabOf(plane, "gone")?.id).toBe("s1");
  });
});

it("moves to the next and previous tab, wrapping around", () => {
  expect(tabAfter(plane, "s3", 1)?.id).toBe("s1");
  expect(tabAfter(plane, "s1", -1)?.id).toBe("s3");
  expect(tabAfter(plane, undefined, 1)?.id).toBe("s2");
  expect(tabAfter({ ...plane, tabs: [] }, undefined, 1)).toBeUndefined();
});

describe("activeAfterClosing", () => {
  it("hands the active tab over to the one after it, else the one before", () => {
    expect(activeAfterClosing(daemon, { feat: "s2" }, "s2")).toEqual({
      planeId: "feat",
      session: "s3",
    });
    expect(activeAfterClosing(daemon, { feat: "s3" }, "s3")).toEqual({
      planeId: "feat",
      session: "s2",
    });
  });

  it("forgets it once the plane's last tab closes", () => {
    const alone = { ...daemon, planes: [{ ...plane, tabs: [tab("s1", 1)] }] };
    expect(activeAfterClosing(alone, undefined, "s1")).toEqual({ planeId: "feat", session: null });
  });

  it("leaves it when another tab closes", () => {
    expect(activeAfterClosing(daemon, { feat: "s2" }, "s3")).toBeUndefined();
    expect(activeAfterClosing(daemon, undefined, "elsewhere")).toBeUndefined();
  });
});

describe("paneView", () => {
  const shell = (extra: Partial<ReturnType<typeof session>>) => ({
    ...session("s1", 1, "feat"),
    ...extra,
  });

  it("is the terminal while the process runs", () => {
    expect(paneView(daemonData({ sessions: [shell({})] }), "s1", false)).toEqual({
      root: "/planes/feat",
    });
    expect(paneView(daemonData(), "s1", false)).toBeUndefined();
  });

  it("ends a shell with its exit code, or why it couldn't start", () => {
    const exited = shell({ status: { state: "exited", code: 1 } });
    expect(paneView(daemonData({ sessions: [exited] }), "s1", false)?.end).toEqual({
      kind: "shell",
      message: "[process exited with code 1]",
      failed: false,
      gone: false,
    });
    const failed = shell({ status: { state: "spawnFailed", error: "spawn /bin/zshh" } });
    expect(paneView(daemonData({ sessions: [failed] }), "s1", false)?.end).toMatchObject({
      message: "spawn /bin/zshh",
      failed: true,
    });
  });

  it("can't restart where the plane or the root is gone", () => {
    const exited = shell({ status: { state: "exited", code: 0 } });
    expect(paneView(daemonData({ sessions: [exited] }), "s1", true)?.end?.gone).toBe(true);
    const rootGone = { ...exited, rootGone: true };
    expect(paneView(daemonData({ sessions: [rootGone] }), "s1", false)?.end?.gone).toBe(true);
  });

  it("ends an agent with a card that resumes its agent session", () => {
    const claude = shell({ agent: { kind: "claude" }, status: { state: "exited", code: 1 } });
    const data = daemonData({
      sessions: [claude],
      agents: [agent("s1", { state: { kind: "exited" } })],
    });
    expect(paneView(data, "s1", false)?.end).toEqual({
      kind: "agent",
      title: "Claude exited",
      detail: " (code 1)",
      action: "Resume",
      gone: false,
    });
    const clean = { ...claude, status: { state: "exited" as const, code: 0 } };
    expect(paneView(daemonData({ sessions: [clean] }), "s1", false)?.end).toEqual({
      kind: "agent",
      title: "Claude exited",
      action: "Start again",
      gone: false,
    });
  });

  it("offers to retry an agent that couldn't start", () => {
    const failed = shell({
      agent: { kind: "claude" },
      status: { state: "spawnFailed", error: "spawn claude: No such file" },
    });
    expect(paneView(daemonData({ sessions: [failed] }), "s1", false)?.end).toEqual({
      kind: "agent",
      title: "Claude couldn't start",
      error: "spawn claude: No such file",
      action: "Retry",
      gone: false,
    });
  });
});
