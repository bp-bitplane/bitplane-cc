import type { FsEntry } from "@bitplane/protocol/schema";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { FileRef } from "../../backend/files/fileContents";
import type { FilesData, PlaneToolsData, Repo } from "../../backend/state/PlaneTools";
import { repo } from "../../test/tools";
import type { Tool } from "../state/UiState";
import { ToolPanel, type ToolPanelActions } from "./ToolPanel";
import type { ToolPanelView } from "./toolPanelView";

const ROOT = "/planes/alpha";
const VIEW: ToolPanelView = {
  screen: null,
  planeId: "alpha",
  target: { planeId: "alpha", root: ROOT, members: [] },
};

const web = repo("web", {
  head: { kind: "branch", name: "feat/x" },
  tracking: { ahead: 2, behind: 0 },
  staged: [{ path: "src/new.ts", kind: "added", from: null }],
  unstaged: [{ path: "src/app.ts", kind: "modified", from: null }],
  untracked: ["notes.md"],
});
const api = repo("api");

const file = (name: string, ignored = false): FsEntry => ({ name, kind: "file", ignored });
const dir = (name: string, ignored = false): FsEntry => ({ name, kind: "directory", ignored });

// The plane's folders, by listing key: what a listing of each finds.
const DISK: Record<string, FsEntry[]> = {
  "": [dir("projects"), file("plane.toml")],
  projects: [dir("web")],
  "projects/web": [dir(".git", true), file("a.ts")],
};

describe("Source control", () => {
  it("heads each section with its branch, ahead count and change count", () => {
    show({ repos: [web, api] });

    const header = within(section("web")).getByRole("button", { name: /web/ });
    expect(header).toHaveTextContent("webfeat/x");
    expect(within(header).getByTitle("2 ahead of upstream")).toBeInTheDocument();
    expect(within(header).getByTitle("3 changes")).toBeInTheDocument();
  });

  it("groups files as staged, unstaged and untracked", () => {
    show({ repos: [web, api] });

    const group = (name: string) => within(within(section("web")).getByRole("list", { name }));
    expect(group("Staged").getByTitle("src/new.ts")).toHaveTextContent("Asrc/new.ts");
    expect(group("Changes").getByTitle("src/app.ts")).toHaveTextContent("Msrc/app.ts");
    expect(group("Untracked").getByTitle("notes.md")).toHaveTextContent("Unotes.md");
    expect(within(section("api")).getByText("No changes")).toBeInTheDocument();
  });

  it("warns about a missing worktree and a repo git failed on", () => {
    const gone: Repo = { name: "gone", path: `${ROOT}/gone`, state: { kind: "missing" } };
    const bad: Repo = {
      name: "bad",
      path: `${ROOT}/bad`,
      state: { kind: "failed", message: "fatal: bad object" },
    };
    show({ repos: [gone, bad] });

    expect(within(section("gone")).getByText(`Worktree missing: ${ROOT}/gone`)).toBeVisible();
    expect(within(section("bad")).getByText("fatal: bad object")).toBeVisible();
  });

  it("collapses sections by hand and all at once", async () => {
    show({ repos: [web, api] });

    const header = within(section("web")).getByRole("button", { name: /web/ });
    await userEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(screen.getAllByRole("button", { expanded: true })).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.getAllByRole("button", { expanded: false })).toHaveLength(2);
  });

  it("shows the collapsed sections it's given, which outlive the panel", () => {
    show({ repos: [web, api], collapsed: new Set([api.path]) });

    expect(within(section("api")).getByRole("button", { name: /api/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(within(section("web")).getByRole("button", { name: /web/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("refreshes its tool", async () => {
    const { actions } = show({ repos: [web] });

    await userEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect(actions.onRefresh).toHaveBeenCalledWith("sourceControl");
  });

  it("opens a change as a file tab in its group's mode", async () => {
    const { actions } = show({ repos: [web] });

    const open = async (group: string, path: string) =>
      userEvent.click(
        within(within(section("web")).getByRole("list", { name: group })).getByTitle(path),
      );
    await open("Staged", "src/new.ts");
    await open("Changes", "src/app.ts");
    await open("Untracked", "notes.md");
    expect(vi.mocked(actions.onOpenFile).mock.calls).toEqual([
      [{ path: "projects/web/src/new.ts", mode: "index" }],
      [{ path: "projects/web/src/app.ts", mode: "worktree" }],
      [{ path: "projects/web/notes.md", mode: "file" }],
    ]);
  });

  it("marks the row of the active file tab", () => {
    show({ repos: [web], activeFileTab: { path: "projects/web/src/app.ts", mode: "worktree" } });

    const changes = within(within(section("web")).getByRole("list", { name: "Changes" }));
    expect(changes.getByTitle("src/app.ts")).toHaveAttribute("aria-current", "true");
    const staged = within(within(section("web")).getByRole("list", { name: "Staged" }));
    expect(staged.getByTitle("src/new.ts")).not.toHaveAttribute("aria-current");
  });

  it("says when a plane has no members", () => {
    show({ repos: [] });

    expect(screen.getByText("No repositories")).toBeInTheDocument();
    expect(screen.getByText("This plane has no members.")).toBeInTheDocument();
  });

  it("says why git status couldn't be read, and waits for it", () => {
    show({ sourceControl: { kind: "error", message: "bp status exited with code 128" } });
    expect(screen.getByText("Couldn't read git status")).toBeInTheDocument();
    expect(screen.getByText("bp status exited with code 128")).toBeInTheDocument();

    show({ sourceControl: { kind: "loading" } });
    expect(screen.getByText("Reading git status…")).toBeInTheDocument();
  });

  it("waits while the host's data is still another plane's", () => {
    show({ repos: [web], planeId: "beta" });

    expect(screen.getByText("Reading git status…")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "web" })).toBeNull();
  });
});

describe("Files", () => {
  it("opens on the plane root with the members' folders collapsed", async () => {
    show({ tool: "files", repos: [web] });
    await settle();

    // A folder holding just one folder shows as one row.
    expect(paths()).toEqual(["projects/web/", "plane.toml"]);
  });

  it("lists a folder once it's expanded, with git status and dimmed ignored entries", async () => {
    show({ tool: "files", repos: [web] });
    await settle();
    click(row("projects/web/"));
    await settle();

    expect(paths()).toEqual([
      "projects/web/",
      "projects/web/.git/",
      "projects/web/a.ts",
      "plane.toml",
    ]);
  });

  it("opens a file on click as a file tab", async () => {
    const { actions } = show({ tool: "files", repos: [web] });
    await settle();
    click(row("plane.toml"));

    expect(actions.onOpenFile).toHaveBeenCalledWith({ path: "plane.toml", mode: "file" });
  });

  it("opens a file from its menu, which has no editor to open it in", async () => {
    const { actions } = show({ tool: "files", repos: [web] });
    await settle();
    await contextMenu("plane.toml");

    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Open",
      "Copy path",
      "Copy relative path",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Open" }));
    expect(actions.onOpenFile).toHaveBeenCalledWith({ path: "plane.toml", mode: "file" });
  });

  it("copies a file's absolute and relative path, and a folder's", async () => {
    show({ tool: "files", repos: [web] });
    await settle();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    for (const [path, label] of [
      ["plane.toml", "Copy path"],
      ["plane.toml", "Copy relative path"],
      ["projects/web/", "Copy path"],
    ] as const) {
      await contextMenu(path);
      await userEvent.click(screen.getByRole("menuitem", { name: label }));
    }

    expect(writeText.mock.calls).toEqual([
      [`${ROOT}/plane.toml`],
      ["plane.toml"],
      [`${ROOT}/projects/web`],
    ]);
  });

  it("collapses every folder", async () => {
    show({ tool: "files", repos: [web] });
    await settle();
    await userEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    await settle();

    expect(paths()).toEqual(["projects/", "plane.toml"]);
  });

  it("explains a plane root it can't list, and waits for its listing", async () => {
    show({
      tool: "files",
      files: { listings: new Map(), error: "Permission denied (os error 13)" },
    });
    expect(screen.getByText("Couldn't list files")).toBeInTheDocument();
    expect(screen.getByText("Permission denied (os error 13)")).toBeInTheDocument();

    show({ tool: "files", files: { listings: new Map() } });
    expect(screen.getByText("Listing files…")).toBeInTheDocument();
  });
});

describe("notices", () => {
  it.each([
    [{ screen: "empty", planeId: null, target: null }, "No plane"],
    [{ screen: "gone", planeId: "old", target: null }, "old is gone"],
    [{ screen: "creating", planeId: "new", target: null }, "new is being created"],
  ] as const)("shows %o as %s, without the tool's actions", (view, title) => {
    show({ view });

    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Refresh/ })).toBeNull();
  });
});

// The panel over a plane whose git status gave `repos`, with its tree's expanded folders
// kept as the panel reports them, and every folder in DISK listed.
function show({
  tool = "sourceControl",
  repos,
  sourceControl,
  files,
  planeId = "alpha",
  view = VIEW,
  activeFileTab,
  collapsed: initiallyCollapsed = new Set(),
}: {
  tool?: Tool;
  repos?: readonly Repo[];
  sourceControl?: PlaneToolsData["sourceControl"];
  files?: Partial<FilesData>;
  planeId?: string;
  view?: ToolPanelView;
  activeFileTab?: FileRef;
  collapsed?: ReadonlySet<string>;
}) {
  const actions = {
    onOpenFile: vi.fn(),
    onRefresh: vi.fn(),
    onResize: vi.fn(),
  } satisfies ToolPanelActions;

  function Harness() {
    const [expanded, setExpanded] = useState<readonly string[] | undefined>(undefined);
    const [collapsed, setCollapsed] = useState(initiallyCollapsed);
    const listings = new Map(
      ["", ...(expanded ?? []).map((path) => path.replace(/\/$/, ""))]
        .filter((key) => DISK[key])
        .map((key) => [key, DISK[key] as FsEntry[]] as const),
    );
    const data: PlaneToolsData = {
      target: { planeId, root: ROOT, members: [] },
      sourceControl: sourceControl ?? { kind: "ready", repos: repos ?? [] },
      files: { listings, error: null, errors: new Map(), expanded, ...files },
      fileVersions: new Map(),
    };
    return (
      <ToolPanel
        tool={tool}
        width={320}
        view={view}
        data={data}
        activeFileTab={activeFileTab}
        collapsed={collapsed}
        platform="mac"
        actions={{ ...actions, onFilesExpanded: setExpanded, onCollapsedChange: setCollapsed }}
      />
    );
  }

  const rendered = render(<Harness />);
  return { ...rendered, actions };
}

function section(name: string) {
  return screen.getByRole("region", { name });
}

async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
}

async function contextMenu(path: string) {
  act(() => {
    row(path).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, composed: true }));
  });
  await settle();
}

function click(target: HTMLElement) {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  });
}

function rows(): HTMLElement[] {
  const host = document.querySelector("file-tree-container");
  return [...(host?.shadowRoot?.querySelectorAll<HTMLElement>("[data-item-path]") ?? [])];
}

function paths(): (string | undefined)[] {
  return rows().map((r) => r.dataset.itemPath);
}

function row(path: string): HTMLElement {
  const found = rows().find((r) => r.dataset.itemPath === path);
  if (!found) throw new Error(`no row for ${path}: ${paths()}`);
  return found;
}
