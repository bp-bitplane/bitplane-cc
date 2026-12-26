// @vitest-environment node
import {
  activateFileTab,
  closeFileTab,
  type FileTabs,
  fileTabTitle,
  openFileTab,
  planeFileTabs,
} from "./fileTabs";

const PLANE = { hostId: "box", planeId: "feat" };

it("opens a tab and makes it active", () => {
  const tabs = openFileTab(new Map(), PLANE, { path: "src/a.ts", mode: "worktree" });

  expect(planeFileTabs(tabs, PLANE)).toEqual({
    tabs: [{ path: "src/a.ts", mode: "worktree" }],
    active: "worktree:src/a.ts",
  });
});

it("focuses the open tab for the same path and mode instead of adding one", () => {
  let tabs: FileTabs = new Map();
  tabs = openFileTab(tabs, PLANE, { path: "src/a.ts", mode: "worktree" });
  tabs = openFileTab(tabs, PLANE, { path: "src/b.ts", mode: "file" });
  tabs = openFileTab(tabs, PLANE, { path: "src/a.ts", mode: "worktree" });

  expect(planeFileTabs(tabs, PLANE)).toEqual({
    tabs: [
      { path: "src/a.ts", mode: "worktree" },
      { path: "src/b.ts", mode: "file" },
    ],
    active: "worktree:src/a.ts",
  });
});

it("opens the same path in another mode as its own tab", () => {
  let tabs: FileTabs = new Map();
  tabs = openFileTab(tabs, PLANE, { path: "src/a.ts", mode: "worktree" });
  tabs = openFileTab(tabs, PLANE, { path: "src/a.ts", mode: "index" });

  expect(planeFileTabs(tabs, PLANE).tabs).toHaveLength(2);
});

it("keeps each plane's tabs apart", () => {
  const tabs = openFileTab(new Map(), PLANE, { path: "a", mode: "file" });

  expect(planeFileTabs(tabs, { hostId: "box", planeId: "other" })).toEqual({
    tabs: [],
    active: null,
  });
});

it("closing the active tab moves to its right neighbour, else its left, else none", () => {
  let tabs: FileTabs = new Map();
  for (const path of ["a", "b", "c"]) tabs = openFileTab(tabs, PLANE, { path, mode: "file" });
  tabs = activateFileTab(tabs, PLANE, "file:b");

  tabs = closeFileTab(tabs, PLANE, "file:b");
  expect(planeFileTabs(tabs, PLANE).active).toBe("file:c");
  tabs = closeFileTab(tabs, PLANE, "file:c");
  expect(planeFileTabs(tabs, PLANE).active).toBe("file:a");
  tabs = closeFileTab(tabs, PLANE, "file:a");
  expect(planeFileTabs(tabs, PLANE)).toEqual({ tabs: [], active: null });
});

it("closing another tab keeps the active one", () => {
  let tabs: FileTabs = new Map();
  for (const path of ["a", "b"]) tabs = openFileTab(tabs, PLANE, { path, mode: "file" });

  tabs = closeFileTab(tabs, PLANE, "file:a");
  expect(planeFileTabs(tabs, PLANE).active).toBe("file:b");
});

it("activating none hands the plane back to its session tabs", () => {
  let tabs = openFileTab(new Map(), PLANE, { path: "a", mode: "file" });
  tabs = activateFileTab(tabs, PLANE, null);

  expect(planeFileTabs(tabs, PLANE)).toEqual({ tabs: [{ path: "a", mode: "file" }], active: null });
});

it("names a tab by its file, and by the side of the change it shows", () => {
  expect(fileTabTitle({ path: "src/a.ts", mode: "file" })).toBe("a.ts");
  expect(fileTabTitle({ path: "src/a.ts", mode: "index" })).toBe("a.ts (Index)");
  expect(fileTabTitle({ path: "a.ts", mode: "worktree" })).toBe("a.ts (Working Tree)");
});
