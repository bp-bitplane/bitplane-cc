// @vitest-environment node
import {
  activateFileTab,
  closeFileTab,
  type FileTab,
  type FileTabs,
  fileTabTitle,
  folderSuffixes,
  keepOpenPreviews,
  markdownPreviewOf,
  openFileTab,
  pinFileTab,
  planeFileTabs,
  resolvePlaneLink,
  setMarkdownPreview,
} from "./fileTabs";

const PLANE = { hostId: "box", planeId: "feat" };

it("opens a tab and makes it active", () => {
  const tabs = openFileTab({}, PLANE, { path: "src/a.ts", mode: "worktree" });

  expect(planeFileTabs(tabs, PLANE)).toEqual({
    tabs: [{ path: "src/a.ts", mode: "worktree", pinned: false }],
    active: "worktree:src/a.ts",
  });
});

it("focuses the open tab for the same path and mode instead of adding one", () => {
  let tabs: FileTabs = {};
  tabs = openFileTab(tabs, PLANE, { path: "src/a.ts", mode: "worktree" });
  tabs = pinFileTab(tabs, PLANE, "worktree:src/a.ts");
  tabs = openFileTab(tabs, PLANE, { path: "src/b.ts", mode: "file" });
  tabs = openFileTab(tabs, PLANE, { path: "src/a.ts", mode: "worktree" });

  expect(planeFileTabs(tabs, PLANE)).toEqual({
    tabs: [
      { path: "src/a.ts", mode: "worktree", pinned: true },
      { path: "src/b.ts", mode: "file", pinned: false },
    ],
    active: "worktree:src/a.ts",
  });
});

it("replaces the plane's preview in place until it's pinned", () => {
  let tabs: FileTabs = {};
  tabs = openFileTab(tabs, PLANE, { path: "a", mode: "file" });
  tabs = pinFileTab(tabs, PLANE, "file:a");
  tabs = openFileTab(tabs, PLANE, { path: "b", mode: "file" });
  tabs = openFileTab(tabs, PLANE, { path: "c", mode: "file" });
  expect(keys(tabs)).toEqual(["file:a!", "file:c"]);

  tabs = pinFileTab(tabs, PLANE, "file:c");
  tabs = openFileTab(tabs, PLANE, { path: "d", mode: "file" });
  expect(keys(tabs)).toEqual(["file:a!", "file:c!", "file:d"]);
});

it("opens the same path in another mode as its own tab", () => {
  let tabs: FileTabs = {};
  tabs = openFileTab(tabs, PLANE, { path: "src/a.ts", mode: "worktree" });
  tabs = pinFileTab(tabs, PLANE, "worktree:src/a.ts");
  tabs = openFileTab(tabs, PLANE, { path: "src/a.ts", mode: "index" });

  expect(planeFileTabs(tabs, PLANE).tabs).toHaveLength(2);
});

it("keeps each plane's tabs apart", () => {
  const tabs = openFileTab({}, PLANE, { path: "a", mode: "file" });

  expect(planeFileTabs(tabs, { hostId: "box", planeId: "other" })).toEqual({
    tabs: [],
    active: null,
  });
});

it("closing the active tab moves to its right neighbour, else its left, else none", () => {
  let tabs: FileTabs = {};
  for (const path of ["a", "b", "c"]) tabs = pinned(tabs, path);
  tabs = activateFileTab(tabs, PLANE, "file:b");

  tabs = closeFileTab(tabs, PLANE, "file:b");
  expect(planeFileTabs(tabs, PLANE).active).toBe("file:c");
  tabs = closeFileTab(tabs, PLANE, "file:c");
  expect(planeFileTabs(tabs, PLANE).active).toBe("file:a");
  tabs = closeFileTab(tabs, PLANE, "file:a");
  expect(planeFileTabs(tabs, PLANE)).toEqual({ tabs: [], active: null });
});

it("closing another tab keeps the active one", () => {
  let tabs: FileTabs = {};
  for (const path of ["a", "b"]) tabs = pinned(tabs, path);

  tabs = closeFileTab(tabs, PLANE, "file:a");
  expect(planeFileTabs(tabs, PLANE).active).toBe("file:b");
});

it("activating none hands the plane back to its session tabs", () => {
  let tabs = openFileTab({}, PLANE, { path: "a", mode: "file" });
  tabs = activateFileTab(tabs, PLANE, null);

  expect(planeFileTabs(tabs, PLANE)).toEqual({
    tabs: [{ path: "a", mode: "file", pinned: false }],
    active: null,
  });
});

it("names a tab by its file, and by the side of the change it shows", () => {
  expect(fileTabTitle({ path: "src/a.ts", mode: "file" })).toBe("a.ts");
  expect(fileTabTitle({ path: "src/a.ts", mode: "index" })).toBe("a.ts (Index)");
  expect(fileTabTitle({ path: "a.ts", mode: "worktree" })).toBe("a.ts (Working Tree)");
});

describe("folderSuffixes", () => {
  it("adds the shortest telling folder only when names collide", () => {
    const suffixes = folderSuffixes([
      tab("api/src/index.ts"),
      tab("web/src/index.ts"),
      tab("web/src/index.ts", "index"),
      tab("index.ts"),
      tab("src/main.ts"),
    ]);

    expect(Object.fromEntries(suffixes)).toEqual({
      "file:api/src/index.ts": "api/src",
      "file:web/src/index.ts": "web/src",
      "index:web/src/index.ts": "web/src",
      "file:index.ts": "./",
    });
  });

  it("stops at one folder when it already differs", () => {
    expect([...folderSuffixes([tab("a/x/foo.ts"), tab("b/y/foo.ts")]).values()]).toEqual([
      "x",
      "y",
    ]);
  });
});

describe("resolvePlaneLink", () => {
  it.each([
    ["README.md", "docs/guide.md", "../README.md"],
    ["docs/setup.md", "docs/guide.md", "setup.md"],
    ["docs/setup.md", "docs/guide.md", "./setup.md"],
    ["docs/api/x.md", "docs/guide.md", "./api/../api/./x.md"],
    ["src/main.ts", "README.md", "src/main.ts"],
    ["docs/setup.md", "docs/guide.md", "setup.md?plain=1#L3"],
    ["docs/my notes.md", "docs/guide.md", "my%20notes.md"],
    ["README.md", "docs/guide.md", "/README.md"],
    ["LICENSE", "docs/guide.md", "/src/../LICENSE"],
  ])("resolves to %s from %s for %s", (expected, from, href) => {
    expect(resolvePlaneLink(from, href)).toBe(expected);
  });

  it.each([
    ["above the plane root", "docs/guide.md", "../../README.md"],
    ["through the root and back", "README.md", "/../README.md"],
    ["a folder with a trailing /", "docs/guide.md", "api/"],
    ["the plane root", "docs/guide.md", ".."],
    ["a pure #anchor", "docs/guide.md", "#install"],
    ["an https link", "docs/guide.md", "https://example.com/a.md"],
    ["a protocol-relative link", "docs/guide.md", "//example.com/a.md"],
    ["a malformed escape", "docs/guide.md", "100%.md"],
  ])("is null for %s", (_, from, href) => {
    expect(resolvePlaneLink(from, href)).toBeNull();
  });
});

const tab = (path: string, mode: FileTab["mode"] = "file"): FileTab => ({
  path,
  mode,
  pinned: true,
});

const pinned = (tabs: FileTabs, path: string) =>
  pinFileTab(openFileTab(tabs, PLANE, { path, mode: "file" }), PLANE, `file:${path}`);

const keys = (tabs: FileTabs) =>
  planeFileTabs(tabs, PLANE).tabs.map((t) => `${t.mode}:${t.path}${t.pinned ? "!" : ""}`);

describe("Markdown previews", () => {
  it("keeps a tab's choice by its host and plane", () => {
    const other = { hostId: "box", planeId: "main" };
    const previews = setMarkdownPreview({}, PLANE, "file:README.md", false);

    expect(markdownPreviewOf(previews, PLANE, "file:README.md")).toBe(false);
    expect(markdownPreviewOf(previews, other, "file:README.md")).toBeUndefined();
  });

  it("forgets the choices of tabs no longer open, and keeps the rest", () => {
    let tabs = openFileTab({}, PLANE, { path: "README.md", mode: "file" });
    tabs = pinFileTab(tabs, PLANE, "file:README.md");
    tabs = openFileTab(tabs, PLANE, { path: "docs/a.md", mode: "file" });
    let previews = setMarkdownPreview({}, PLANE, "file:README.md", false);
    previews = setMarkdownPreview(previews, PLANE, "file:docs/a.md", true);
    tabs = openFileTab(tabs, PLANE, { path: "docs/b.md", mode: "file" });

    const kept = keepOpenPreviews(previews, tabs);

    expect(markdownPreviewOf(kept, PLANE, "file:README.md")).toBe(false);
    expect(markdownPreviewOf(kept, PLANE, "file:docs/a.md")).toBeUndefined();
    expect(keepOpenPreviews(kept, tabs)).toBe(kept);
    expect(keepOpenPreviews(kept, {})).toEqual({});
  });
});
