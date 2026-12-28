import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { FileContents, FileDiff, FileText } from "../../backend/files/fileContents";
import type { FileTab } from "../state/fileTabs";
import type { DiffStyle } from "../state/UiState";
import { type FileReader, FileTabView, type FileTabViewProps } from "./FileTabView";

vi.mock("./DiffView", () => ({
  default: (props: { kind: string; diffStyle?: string; contents?: string }) => (
    <div data-testid="diff-view" data-kind={props.kind} data-style={props.diffStyle}>
      {props.contents}
    </div>
  ),
  highlightCode: async (code: string, lang: string) =>
    lang === "ts" ? [[{ content: code, color: "#ff0000" }]] : null,
}));

const tab = (mode: FileTab["mode"] = "worktree", path = "web/src/foo.ts"): FileTab => ({
  path,
  mode,
  pinned: true,
});

const PATCH = [
  "diff --git a/src/foo.ts b/src/foo.ts",
  "--- a/src/foo.ts",
  "+++ b/src/foo.ts",
  "@@ -3,3 +3,3 @@",
  " one",
  "-two",
  "+deux",
  " three",
  "",
].join("\n");

describe("FileTabView", () => {
  it("renders a diff, unified by default, and switches layout", async () => {
    const reader = fakeReader({ diff: () => ({ kind: "diff", patch: PATCH }) });
    renderTab({ reader });

    const view = await screen.findByTestId("diff-view");
    expect(view).toHaveAttribute("data-kind", "patch");
    expect(view).toHaveAttribute("data-style", "unified");
    expect(reader.calls).toEqual([["diff", { path: "web/src/foo.ts", mode: "worktree" }, false]]);
    await userEvent.click(screen.getByRole("button", { name: "Split" }));
    expect(screen.getByTestId("diff-view")).toHaveAttribute("data-style", "split");
  });

  it("offers no Open in VS Code", async () => {
    renderTab({ reader: fakeReader({ diff: () => ({ kind: "binary", oldSize: 1, newSize: 2 }) }) });

    await screen.findByText("1 B → 2 B");
    expect(screen.queryByRole("button", { name: "Open in VS Code" })).toBeNull();
  });

  it("shows a rename as old → new", async () => {
    const patch =
      "diff --git a/a.ts b/b.ts\nsimilarity index 100%\nrename from a.ts\nrename to b.ts\n";
    renderTab({ tab: tab("index"), reader: fakeReader({ diff: () => ({ kind: "diff", patch }) }) });

    expect(await screen.findByText("a.ts → b.ts")).toBeInTheDocument();
  });

  it("shows plain contents when there's no diff", async () => {
    renderTab({ tab: tab("file"), reader: fakeReader({ text: () => text("hello") }) });

    const view = await screen.findByTestId("diff-view");
    expect(view).toHaveAttribute("data-kind", "file");
    expect(view).toHaveTextContent("hello");
    expect(screen.queryByRole("button", { name: "Split" })).toBeNull();
  });

  it("says when the change is gone", async () => {
    renderTab({ tab: tab("index"), reader: fakeReader({ diff: () => ({ kind: "none" }) }) });

    expect(await screen.findByRole("heading", { name: "No changes" })).toBeInTheDocument();
    expect(screen.getByText("web/src/foo.ts has no staged changes anymore.")).toBeInTheDocument();
  });

  it("shows binary files with their sizes", async () => {
    renderTab({
      reader: fakeReader({ diff: () => ({ kind: "binary", oldSize: 512, newSize: 2048 }) }),
    });

    expect(await screen.findByText("512 B → 2.0 KB")).toBeInTheDocument();
  });

  it("shows a plain binary file with its size", async () => {
    renderTab({
      tab: tab("file", "icon.png"),
      reader: fakeReader({ text: () => ({ kind: "binary", size: 49_357 }) }),
    });

    expect(await screen.findByRole("heading", { name: "Binary file" })).toBeInTheDocument();
    expect(screen.getByText("48.2 KB")).toBeInTheDocument();
  });

  it("reads a too-large file again when asked to show it anyway", async () => {
    const reader = fakeReader({
      diff: (_, force) =>
        force ? { kind: "diff", patch: PATCH } : { kind: "tooLarge", size: 3 * 1024 * 1024 },
    });
    renderTab({ reader });

    expect(await screen.findByText("3.0 MB")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show anyway" }));
    expect(await screen.findByTestId("diff-view")).toBeInTheDocument();
    expect(reader.calls.map((call) => call[2])).toEqual([false, true]);
  });

  it("holds back a diff with too many changed lines", async () => {
    const lines = Array.from({ length: 20_001 }, (_, i) => `+${i}`).join("\n");
    const patch = `diff --git a/x b/x\n@@ -0,0 +1,20001 @@\n${lines}\n`;
    renderTab({ reader: fakeReader({ diff: () => ({ kind: "diff", patch }) }) });

    expect(await screen.findByText("20,001 changed lines")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show anyway" }));
    expect(await screen.findByTestId("diff-view")).toBeInTheDocument();
  });

  it("shows why a file couldn't be read", async () => {
    renderTab({
      tab: tab("file", "docs/notes.md"),
      reader: fakeReader({
        diff: () => {
          throw new Error("docs/notes.md no longer exists");
        },
      }),
    });

    expect(
      await screen.findByRole("heading", { name: "Couldn't open notes.md" }),
    ).toBeInTheDocument();
    expect(screen.getByText("docs/notes.md no longer exists")).toBeInTheDocument();
  });

  it("shows the panel's notice for a gone or creating plane, and reads nothing", () => {
    const reader = fakeReader({});
    const { rerender } = render(
      <FileTabView {...props({ reader, plane: { name: "feat", kind: "gone" } })} />,
    );
    expect(screen.getByRole("heading", { name: "feat is gone" })).toBeInTheDocument();

    rerender(<FileTabView {...props({ reader, plane: { name: "feat", kind: "creating" } })} />);
    expect(screen.getByRole("heading", { name: "feat is being created" })).toBeInTheDocument();
    expect(reader.calls).toEqual([]);
  });

  it("waits for a reader, then reads", async () => {
    const reader = fakeReader({ diff: () => ({ kind: "none" }) });
    const { rerender } = render(
      <FileTabView {...props({ reader: undefined, tab: tab("index") })} />,
    );
    expect(screen.queryByRole("heading")).toBeNull();

    rerender(<FileTabView {...props({ reader, tab: tab("index") })} />);
    expect(await screen.findByRole("heading", { name: "No changes" })).toBeInTheDocument();
  });

  it("reads again when its version bumps, not when only the reader changes", async () => {
    let diff: FileDiff = { kind: "diff", patch: PATCH };
    const reader = fakeReader({ diff: () => diff, text: () => text("committed") });
    const { rerender } = render(<FileTabView {...props({ reader, tab: tab("file") })} />);
    await screen.findByTestId("diff-view");

    diff = { kind: "plain" };
    rerender(<FileTabView {...props({ reader: { ...reader }, tab: tab("file") })} />);
    expect(reader.calls).toHaveLength(1);
    rerender(<FileTabView {...props({ reader, tab: tab("file"), version: 2 })} />);
    expect(await screen.findByText("committed")).toBeInTheDocument();
  });

  describe("Markdown preview", () => {
    const README = [
      "# Hello",
      "",
      "| a | b |",
      "| - | - |",
      "| 1 | 2 |",
      "",
      "<b>bold</b>",
      "",
      "[docs](https://example.com)",
      "",
      "```ts",
      "const x = 1;",
      "```",
      "",
    ].join("\n");

    const plainFile = (contents = README) => fakeReader({ text: () => text(contents) });

    it.each(["README.md", "docs/Notes.MARKDOWN"])("opens %s on Preview", async (path) => {
      renderTab({ tab: tab("file", path), reader: plainFile() });

      await screen.findByRole("heading", { name: "Hello" });
      expect(screen.getByRole("button", { name: "Preview" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByRole("button", { name: "Source" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    });

    it("renders GFM and switches to Source and back", async () => {
      renderTab({ tab: tab("file", "README.md"), reader: plainFile() });

      expect(await screen.findByRole("heading", { name: "Hello" })).toBeInTheDocument();
      expect(screen.getByRole("table")).toBeInTheDocument();
      expect(screen.queryByTestId("diff-view")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Source" }));
      expect(screen.getByTestId("diff-view")).toHaveTextContent("# Hello");
      await userEvent.click(screen.getByRole("button", { name: "Preview" }));
      expect(await screen.findByRole("heading", { name: "Hello" })).toBeInTheDocument();
    });

    it("keeps raw HTML escaped", async () => {
      const { container } = renderTab({ tab: tab("file", "README.md"), reader: plainFile() });

      await screen.findByRole("heading", { name: "Hello" });
      expect(container.querySelector("b")).toBeNull();
      expect(screen.getByText("<b>bold</b>")).toBeInTheDocument();
    });

    it("doesn't navigate on a link click", async () => {
      renderTab({ tab: tab("file", "README.md"), reader: plainFile() });

      const link = await screen.findByRole("link", { name: "docs" });
      expect(link).toHaveAttribute("href", "https://example.com");
      expect(fireEvent.click(link)).toBe(false);
    });

    it("opens a relative link, a missing file too, but not a folder", async () => {
      const onOpenFile = vi.fn();
      const reader = fakeReader({
        text: () => text("[readme](../README.md) [api](api) [gone](gone.md)"),
        isFolder: (path) => {
          if (path === "gone.md") throw new Error("no such folder");
          return path === "docs/api";
        },
      });
      renderTab({ tab: tab("file", "docs/guide.md"), reader, onOpenFile });

      fireEvent.click(await screen.findByRole("link", { name: "readme" }));
      fireEvent.click(screen.getByRole("link", { name: "api" }));
      fireEvent.click(screen.getByRole("link", { name: "gone" }));
      await waitFor(() => expect(onOpenFile.mock.calls).toEqual([["README.md"], ["docs/gone.md"]]));
    });

    it("highlights a fenced code block once its grammar loads", async () => {
      renderTab({ tab: tab("file", "README.md"), reader: plainFile() });

      const token = await screen.findByText("const x = 1;", { selector: "span" });
      expect(token).toHaveStyle({ color: "#ff0000" });
    });

    it("keeps the preview when the file changes on disk", async () => {
      let contents = README;
      const reader = fakeReader({ text: () => text(contents) });
      const { rerender } = render(
        <Stateful {...props({ reader, tab: tab("file", "README.md") })} />,
      );
      await screen.findByRole("heading", { name: "Hello" });

      contents = "# Changed";
      rerender(<Stateful {...props({ reader, tab: tab("file", "README.md"), version: 2 })} />);
      expect(await screen.findByRole("heading", { name: "Changed" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Preview" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("isn't offered on a Unified diff", async () => {
      renderTab({
        tab: tab("worktree", "README.md"),
        reader: fakeReader({ diff: () => ({ kind: "diff", patch: PATCH }) }),
      });

      await screen.findByTestId("diff-view");
      expect(screen.getByRole("button", { name: "Split" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
    });

    it.each([
      ["worktree", "Working tree"],
      ["index", "Staged"],
    ] as const)("previews both sides of a Split %s diff", async (mode, label) => {
      const reader = fakeReader({
        diff: () => ({ kind: "diff", patch: PATCH }),
        contents: () => ({ old: "# Old", new: "# New" }),
      });
      renderTab({ tab: tab(mode, "README.md"), reader, diffStyle: "split" });

      await screen.findByTestId("diff-view");
      expect(screen.getByRole("button", { name: "Source" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await userEvent.click(screen.getByRole("button", { name: "Preview" }));
      expect(await screen.findByRole("heading", { name: "Old" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "New" })).toBeInTheDocument();
      expect(screen.getByText("Before")).toBeInTheDocument();
      expect(screen.getByText(label)).toBeInTheDocument();
      expect(screen.queryByTestId("diff-view")).toBeNull();

      await userEvent.click(screen.getByRole("button", { name: "Unified" }));
      expect(screen.getByTestId("diff-view")).toHaveAttribute("data-style", "unified");
      expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Split" }));
      expect(await screen.findByRole("heading", { name: "New" })).toBeInTheDocument();
    });

    it("shows why a Split diff's sides couldn't be read", async () => {
      const reader = fakeReader({
        diff: () => ({ kind: "diff", patch: PATCH }),
        contents: () => {
          throw new Error("gone");
        },
      });
      renderTab({ tab: tab("worktree", "README.md"), reader, diffStyle: "split" });

      await screen.findByTestId("diff-view");
      await userEvent.click(screen.getByRole("button", { name: "Preview" }));
      expect(await screen.findByText("gone")).toBeInTheDocument();
    });

    it("isn't offered for other files", async () => {
      renderTab({ tab: tab("file", "notes.txt"), reader: plainFile() });

      await screen.findByTestId("diff-view");
      expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
    });

    it.each([
      ["binary", { kind: "binary", size: 512 }, "512 B"],
      ["too large", { kind: "tooLarge", size: 3 * 1024 * 1024 }, "3.0 MB"],
    ] as const)("isn't offered for a %s file", async (_, contents, size) => {
      renderTab({ tab: tab("file", "README.md"), reader: fakeReader({ text: () => contents }) });

      expect(await screen.findByText(size)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
    });
  });
});

const text = (contents: string): FileText => ({ kind: "text", contents });

type Fake<F extends (...args: never[]) => unknown> = (
  ...args: Parameters<F>
) => Awaited<ReturnType<F>>;

// A reader answering from the test; every call is recorded, and a diff defaults to plain.
function fakeReader(answers: { [K in keyof FileReader]?: Fake<FileReader[K]> }) {
  const calls: unknown[][] = [];
  const answer =
    <K extends keyof FileReader>(name: K, fallback: Fake<FileReader[K]>) =>
    async (...args: Parameters<FileReader[K]>) => {
      calls.push([name, ...args]);
      return ((answers[name] ?? fallback) as (...a: Parameters<FileReader[K]>) => unknown)(...args);
    };
  const reader = {
    diff: answer("diff", () => ({ kind: "plain" })),
    text: answer("text", () => text("")),
    contents: answer("contents", () => ({ old: "", new: "" }) as FileContents),
    isFolder: answer("isFolder", () => false),
  } as FileReader;
  return Object.assign(reader, { calls });
}

function props(overrides: Partial<FileTabViewProps>): FileTabViewProps {
  return {
    tab: tab(),
    plane: { name: "feat", kind: "ready" },
    reader: fakeReader({}),
    version: 1,
    diffStyle: "unified",
    onDiffStyleChange: () => {},
    preview: undefined,
    onPreviewChange: () => {},
    onOpenFile: () => {},
    ...overrides,
  };
}

// The view with its diff style and preview toggle kept, as the app keeps them.
function Stateful(initial: FileTabViewProps) {
  const [diffStyle, setDiffStyle] = useState<DiffStyle>(initial.diffStyle);
  const [preview, setPreview] = useState(initial.preview);
  return (
    <FileTabView
      {...initial}
      diffStyle={diffStyle}
      onDiffStyleChange={setDiffStyle}
      preview={preview}
      onPreviewChange={setPreview}
    />
  );
}

const renderTab = (overrides: Partial<FileTabViewProps>) =>
  render(<Stateful {...props(overrides)} />);
