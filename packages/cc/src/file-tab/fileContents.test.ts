// @vitest-environment node
import type { Blob, FsEntry, GitStatus } from "@bitplane/protocol/schema";
import { Effect } from "effect";
import { RpcError } from "../clients/RpcClient";
import {
  diffSides,
  type FileContentsClient,
  type FileTarget,
  fileText,
  isFolder,
  loadFileContents,
  loadFileDiff,
  loadFileText,
  type Side,
} from "./fileContents";

const text = (value: string): Side => ({ kind: "bytes", bytes: new TextEncoder().encode(value) });
const MISSING: Side = { kind: "missing" };

describe("diffSides", () => {
  it("makes a git-style patch of a change", () => {
    expect(diffSides("a.txt", "a.txt", text("one\ntwo\n"), text("one\nstaged\n"), "none")).toEqual({
      kind: "diff",
      patch:
        "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,2 +1,2 @@\n one\n-two\n+staged\n",
    });
  });
  it("shows what the mode says for equal sides", () => {
    expect(diffSides("a", "a", text("same\n"), text("same\n"), "plain")).toEqual({ kind: "plain" });
    expect(diffSides("a", "a", text("same\n"), text("same\n"), "none")).toEqual({ kind: "none" });
    expect(diffSides("a", "a", MISSING, MISSING, "none")).toEqual({ kind: "none" });
  });

  it("adds every line of a new file and removes every line of a deleted one", () => {
    expect(diffSides("n.txt", "n.txt", MISSING, text("x\ny\n"), "none")).toEqual({
      kind: "diff",
      patch:
        "diff --git a/n.txt b/n.txt\nnew file mode 100644\n--- /dev/null\n+++ b/n.txt\n@@ -0,0 +1,2 @@\n+x\n+y\n",
    });
    expect(diffSides("n.txt", "n.txt", text("x\n"), MISSING, "none")).toEqual({
      kind: "diff",
      patch:
        "diff --git a/n.txt b/n.txt\ndeleted file mode 100644\n--- a/n.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n",
    });
  });

  it("diffs a rename against its old path", () => {
    const diff = diffSides("old.txt", "new.txt", text("a\nb\n"), text("a\nc\n"), "none");
    expect(diff.kind === "diff" && diff.patch).toMatch(
      /^diff --git a\/old.txt b\/new.txt\nrename from old.txt\nrename to new.txt\n--- a\/old.txt\n\+\+\+ b\/new.txt\n/,
    );
  });

  it("marks a missing final newline", () => {
    const diff = diffSides("a", "a", text("a\n"), text("a\nb"), "none");
    expect(diff.kind === "diff" && diff.patch).toMatch(/\+b\n\\ No newline at end of file\n$/);
  });

  it("reports the sizes of binary sides", () => {
    const binary: Side = { kind: "bytes", bytes: new Uint8Array([0, 1, 2]) };
    expect(diffSides("a", "a", MISSING, binary, "none")).toEqual({
      kind: "binary",
      oldSize: 0,
      newSize: 3,
    });
    expect(fileText(binary)).toEqual({ kind: "binary", size: 3 });
  });

  it("is too large when a side was read without its bytes", () => {
    expect(
      diffSides("a", "a", text("small"), { kind: "tooLarge", size: 2_000_000 }, "none"),
    ).toEqual({ kind: "tooLarge", size: 2_000_000 });
    expect(fileText({ kind: "tooLarge", size: 5 })).toEqual({ kind: "tooLarge", size: 5 });
  });

  it("shows plain text as it is", () => {
    expect(fileText(text("hello"))).toEqual({ kind: "text", contents: "hello" });
  });
});

describe("loadFileDiff", () => {
  it("compares HEAD with the index, the index with the worktree, and HEAD with the worktree", async () => {
    const daemon = fake({
      head: { "/p/web/a.txt": "one\ntwo\n" },
      index: { "/p/web/a.txt": "one\nstaged\n" },
      disk: { "/p/web/a.txt": "one\nstaged\nunstaged\n" },
    });
    const target = plane({ staged: [change("a.txt")], unstaged: [change("a.txt")] });

    const index = await patchOf(
      loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "index" }),
    );
    const worktree = await patchOf(
      loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "worktree" }),
    );
    const file = await patchOf(
      loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "file" }),
    );

    expect(index).toContain("-two\n+staged\n");
    expect(index).not.toContain("unstaged");
    expect(worktree).toContain(" staged\n+unstaged\n");
    expect(file).toMatch(/^diff --git a\/a.txt b\/a.txt\n/);
    expect(file).toContain("-two\n+staged\n+unstaged\n");
    expect(daemon.calls).toContainEqual({
      method: "git.show",
      params: { repo: "/p/web", path: "a.txt", rev: "head", maxBytes: 1_000_000 },
    });
  });

  it("reads a staged rename's old side from its old path", async () => {
    const daemon = fake({ head: { "/p/web/old.txt": "a\n" }, index: { "/p/web/new.txt": "b\n" } });
    const target = plane({ staged: [{ kind: "renamed", path: "new.txt", from: "old.txt" }] });

    const index = await patchOf(
      loadFileDiff(daemon.client, target, { path: "web/new.txt", mode: "index" }),
    );
    const worktree = await run(
      loadFileDiff(daemon.client, target, { path: "web/new.txt", mode: "worktree" }),
    );

    expect(index).toMatch(
      /^diff --git a\/old.txt b\/new.txt\nrename from old.txt\nrename to new.txt\n/,
    );
    expect(worktree).toEqual({ kind: "none" });
  });

  it("shows an untracked file as new, with no index change", async () => {
    const daemon = fake({ disk: { "/p/web/dir/n.txt": "x\n" } });
    const target = plane({ untracked: ["dir/"] });

    const worktree = await patchOf(
      loadFileDiff(daemon.client, target, { path: "web/dir/n.txt", mode: "worktree" }),
    );
    const index = await run(
      loadFileDiff(daemon.client, target, { path: "web/dir/n.txt", mode: "index" }),
    );

    expect(worktree).toContain("new file mode 100644\n--- /dev/null\n+++ b/dir/n.txt\n");
    expect(index).toEqual({ kind: "none" });
  });

  it("is plain when unchanged, ignored or outside every repo", async () => {
    const daemon = fake({
      disk: { "/p/web/a.txt": "a\n", "/p/web/build.log": "log\n", "/p/notes.md": "# notes\n" },
      dirs: { "/p/web": [entry("a.txt"), entry("build.log", true)] },
    });
    const target = plane({ unstaged: [change("build.log")] });

    expect(
      await run(loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "file" })),
    ).toEqual({
      kind: "plain",
    });
    expect(
      await run(loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "worktree" })),
    ).toEqual({
      kind: "none",
    });
    expect(
      await run(loadFileDiff(daemon.client, target, { path: "web/build.log", mode: "worktree" })),
    ).toEqual({
      kind: "plain",
    });
    expect(
      await run(loadFileDiff(daemon.client, target, { path: "notes.md", mode: "file" })),
    ).toEqual({
      kind: "plain",
    });
  });

  it("is too large past the limit, and reads up to the daemon's own limit when forced", async () => {
    const daemon = fake({
      head: { "/p/web/big": "a\n" },
      disk: { "/p/web/big": "b".repeat(1_000_001) },
    });
    const target = plane({ unstaged: [change("big")] });

    expect(
      await run(loadFileDiff(daemon.client, target, { path: "web/big", mode: "file" })),
    ).toEqual({
      kind: "tooLarge",
      size: 1_000_001,
    });
    const forced = await run(
      loadFileDiff(daemon.client, target, { path: "web/big", mode: "file" }, { force: true }),
    );

    expect(forced.kind).toBe("diff");
    expect(daemon.calls.at(-1)).toEqual({
      method: "fs.read",
      params: { path: "/p/web/big", maxBytes: null },
    });
  });

  it("fails when the file is gone from every side, or names a path outside the plane", async () => {
    const daemon = fake({});
    const target = plane({ unstaged: [change("a.txt")] });

    expect(
      await failure(loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "file" })),
    ).toBe("web/a.txt no longer exists");
    expect(
      await failure(loadFileDiff(daemon.client, target, { path: "notes.md", mode: "file" })),
    ).toBe("notes.md no longer exists");
    expect(await failure(loadFileDiff(daemon.client, target, { path: "../x", mode: "file" }))).toBe(
      "../x isn't a path inside the plane",
    );
  });

  it("fails with the daemon's message when a read fails otherwise", async () => {
    const daemon = fake({ failRead: "permission denied" });
    const target = plane({ unstaged: [change("a.txt")] });

    expect(
      await failure(loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "worktree" })),
    ).toBe("permission denied");
  });

  it("fails while the file's repo has no status", async () => {
    const daemon = fake({ disk: { "/p/web/a.txt": "a\n" } });
    const target: FileTarget = { root: "/p", repos: [{ path: "/p/web", status: undefined }] };

    expect(
      await failure(loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "file" })),
    ).toBe("git status of web isn't known yet");
  });

  it("fails with git's message when the file's repo has none", async () => {
    const daemon = fake({ disk: { "/p/web/a.txt": "a\n" } });
    const target: FileTarget = {
      root: "/p",
      repos: [{ path: "/p/web", status: undefined, error: "not a git repository" }],
    };

    expect(
      await failure(loadFileDiff(daemon.client, target, { path: "web/a.txt", mode: "file" })),
    ).toBe("not a git repository");
  });
});

describe("loadFileText", () => {
  it("reads a file's text, and fails once it's gone", async () => {
    const daemon = fake({ disk: { "/p/notes.md": "# notes\n" } });

    expect(await run(loadFileText(daemon.client, "/p", "notes.md"))).toEqual({
      kind: "text",
      contents: "# notes\n",
    });
    expect(await failure(loadFileText(daemon.client, "/p", "gone.md"))).toBe(
      "gone.md no longer exists",
    );
  });
});

describe("loadFileContents", () => {
  it("gives both sides of a diff, empty where a side doesn't exist", async () => {
    const daemon = fake({ index: { "/p/web/a.txt": "one\n" }, disk: { "/p/web/a.txt": "two\n" } });
    const target = plane({ unstaged: [change("a.txt")], untracked: ["n.txt"] });
    daemon.disk["/p/web/n.txt"] = "new\n";

    expect(
      await run(loadFileContents(daemon.client, target, { path: "web/a.txt", mode: "worktree" })),
    ).toEqual({
      old: "one\n",
      new: "two\n",
    });
    expect(
      await run(loadFileContents(daemon.client, target, { path: "web/n.txt", mode: "worktree" })),
    ).toEqual({
      old: "",
      new: "new\n",
    });
  });
});

describe("isFolder", () => {
  it("tells a folder from a file or a missing path by its parent's listing", async () => {
    const daemon = fake({
      dirs: { "/p/docs": [{ name: "api", kind: "directory", ignored: false }, entry("a.md")] },
    });

    expect(await run(isFolder(daemon.client, "/p", "docs/api"))).toBe(true);
    expect(await run(isFolder(daemon.client, "/p", "docs/a.md"))).toBe(false);
    expect(await run(isFolder(daemon.client, "/p", "docs/nope"))).toBe(false);
    expect(daemon.calls.at(-1)).toEqual({ method: "fs.list", params: { path: "/p/docs" } });
  });
});

const CLEAN: GitStatus = {
  head: { kind: "branch", name: "main" },
  tracking: null,
  staged: [],
  unstaged: [],
  untracked: [],
};

// The plane at /p with its one member repo at /p/web.
const plane = (status: Partial<GitStatus>): FileTarget => ({
  root: "/p",
  repos: [{ path: "/p/web", status: { ...CLEAN, ...status } }],
});

const change = (path: string) => ({ kind: "modified" as const, path, from: null });

const entry = (name: string, ignored = false): FsEntry => ({ name, kind: "file", ignored });

interface FakeFiles {
  readonly head?: Record<string, string>;
  readonly index?: Record<string, string>;
  readonly disk?: Record<string, string>;
  readonly dirs?: Record<string, readonly FsEntry[]>;
  readonly failRead?: string;
}

// A daemon's fs and git reads, by absolute path.
function fake(files: FakeFiles) {
  const calls: Array<{ method: string; params: unknown }> = [];
  const disk = { ...files.disk };
  const notFound = (path: string) =>
    new RpcError({
      code: -32000,
      message: `${path} not found`,
      data: { code: "NOT_FOUND", detail: null },
    });
  const blob = (
    contents: string | undefined,
    path: string,
    maxBytes: number | null | undefined,
  ) => {
    if (contents === undefined) return Effect.fail(notFound(path));
    const bytes = new TextEncoder().encode(contents);
    const over = maxBytes != null && bytes.length > maxBytes;
    return Effect.succeed<Blob>({ size: bytes.length, data: over ? null : base64(bytes) });
  };
  const client: FileContentsClient = {
    fs: {
      read: (params) => {
        calls.push({ method: "fs.read", params });
        if (files.failRead)
          return Effect.fail(new RpcError({ code: -32000, message: files.failRead, data: null }));
        return blob(disk[params.path], params.path, params.maxBytes);
      },
      list: (params) => {
        calls.push({ method: "fs.list", params });
        return Effect.succeed({ entries: [...(files.dirs?.[params.path] ?? [])] });
      },
    },
    git: {
      show: (params) => {
        calls.push({ method: "git.show", params });
        const path = `${params.repo}/${params.path}`;
        const contents = params.rev === "head" ? files.head?.[path] : files.index?.[path];
        return blob(contents, path, params.maxBytes);
      },
    },
  };
  return { client, calls, disk };
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);

const patchOf = async (effect: Effect.Effect<FileDiffResult, unknown>) => {
  const diff = await run(effect);
  if (diff.kind !== "diff") throw new Error(`expected a diff, got ${diff.kind}`);
  return diff.patch;
};

type FileDiffResult = ReturnType<typeof diffSides>;

const failure = async <A>(effect: Effect.Effect<A, { readonly message: string }>) =>
  run(Effect.flip(effect)).then((error) => error.message);
