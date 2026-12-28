import type { Blob, GitStatus } from "@bitplane/protocol/schema";
import { structuredPatch } from "diff";
import { Effect, Schema } from "effect";
import type { DaemonClient } from "../clients/DaemonClient";
import { RpcError } from "../clients/RpcClient";
import type { CallError } from "../clients/rpcMethods";

// What a file is compared as: `index` is HEAD↔index, `worktree` index↔worktree (both from
// Source control), and `file` HEAD↔worktree, plain when unchanged.
export type FileTabMode = "index" | "worktree" | "file";

// A file of a plane as a tab shows it: which file, and which side of it.
export interface FileRef {
  // Relative to the plane root, `/`-separated.
  readonly path: string;
  readonly mode: FileTabMode;
}

// The calls on a daemon connection that file tabs read with.
export interface FileContentsClient {
  readonly fs: Pick<DaemonClient["fs"], "read" | "list">;
  readonly git: Pick<DaemonClient["git"], "show">;
}

// The plane a file tab reads from: its root, and its member repos at absolute paths with
// their last git status; null is not a repo, undefined not known, with `error` when git
// status failed.
export interface FileTarget {
  readonly root: string;
  readonly repos: ReadonlyArray<{
    readonly path: string;
    readonly status: GitStatus | null | undefined;
    readonly error?: string;
  }>;
}

// Why a file tab couldn't show its file, in words for the "Couldn't open" screen.
export class FileUnreadable extends Schema.TaggedError<FileUnreadable>()("FileUnreadable", {
  message: Schema.String,
}) {}

export type FileDiff =
  | { readonly kind: "diff"; readonly patch: string }
  // Nothing to compare: ignored, outside any repo, or unchanged in `file` mode.
  | { readonly kind: "plain" }
  | { readonly kind: "binary"; readonly oldSize: number; readonly newSize: number }
  | { readonly kind: "tooLarge"; readonly size: number }
  // The change an `index` or `worktree` tab showed is gone.
  | { readonly kind: "none" };

export type FileText =
  | { readonly kind: "text"; readonly contents: string }
  | { readonly kind: "binary"; readonly size: number }
  | { readonly kind: "tooLarge"; readonly size: number };

export interface FileContents {
  readonly old: string;
  readonly new: string;
}

// One side of a diff as read: `missing` is not in that revision or not on disk, and
// `tooLarge` was read without its bytes, past the limit asked for.
export type Side =
  | { readonly kind: "missing" }
  | { readonly kind: "tooLarge"; readonly size: number }
  | { readonly kind: "bytes"; readonly bytes: Uint8Array };

// Past this on either side, a file is a placeholder instead of a diff.
export const MAX_FILE_BYTES = 1_000_000;

// What a file tab of `file` shows. `force` reads past MAX_FILE_BYTES ("Show anyway").
export const loadFileDiff = (
  client: FileContentsClient,
  target: FileTarget,
  { path, mode }: FileRef,
  { force = false }: { readonly force?: boolean } = {},
): Effect.Effect<FileDiff, FileUnreadable> =>
  Effect.gen(function* () {
    const limit = force ? null : MAX_FILE_BYTES;
    const located = yield* locate(client, target, path);
    if (!located.repo) return yield* plainUnlessGone(client, located.path, path);
    const { repo } = located;
    const change = changeOf(repo, mode);
    if (!change) {
      return mode === "file"
        ? yield* plainUnlessGone(client, located.path, path)
        : ({ kind: "none" } as const);
    }
    const [old, next] = yield* sides(client, located.path, repo, change, mode, limit);
    if (old.kind === "missing" && next.kind === "missing") return yield* gone(path);
    return diffSides(change.oldPath, repo.path, old, next, mode === "file" ? "plain" : "none");
  });

// A file's contents for a file tab with no diff to show.
export const loadFileText = (
  client: FileContentsClient,
  root: string,
  path: string,
): Effect.Effect<FileText, FileUnreadable> =>
  Effect.gen(function* () {
    const absolute = yield* planePath(root, path);
    const side = yield* readDisk(client, absolute, MAX_FILE_BYTES).pipe(
      Effect.mapError(describe(path)),
    );
    if (side.kind === "missing") return yield* gone(path);
    return fileText(side);
  });

// Both sides of a diff, so unchanged context can be expanded; a side that doesn't exist
// is empty.
export const loadFileContents = (
  client: FileContentsClient,
  target: FileTarget,
  { path, mode }: FileRef,
): Effect.Effect<FileContents, FileUnreadable> =>
  Effect.gen(function* () {
    const located = yield* locate(client, target, path);
    if (!located.repo) {
      const side = yield* readDisk(client, located.path, null).pipe(
        Effect.mapError(describe(path)),
      );
      return { old: "", new: textOf(side) };
    }
    const change = changeOf(located.repo, mode) ?? { oldPath: located.repo.path, untracked: false };
    const [old, next] = yield* sides(client, located.path, located.repo, change, mode, null);
    return { old: textOf(old), new: textOf(next) };
  });

// Whether the plane path names a folder, by its parent's listing.
export const isFolder = (
  client: FileContentsClient,
  root: string,
  path: string,
): Effect.Effect<boolean, FileUnreadable> =>
  Effect.gen(function* () {
    const absolute = yield* planePath(root, path);
    const folder = absolute.slice(0, absolute.lastIndexOf("/"));
    const name = absolute.slice(folder.length + 1);
    const listed = yield* client.fs.list({ path: folder }).pipe(Effect.mapError(describe(path)));
    return listed.entries.some((entry) => entry.name === name && entry.kind === "directory");
  });

// `old` at `oldPath` against `new` at `newPath`, both relative to their repo;
// `unchanged` is what equal sides show.
export function diffSides(
  oldPath: string,
  newPath: string,
  old: Side,
  next: Side,
  unchanged: "plain" | "none",
): FileDiff {
  if (old.kind === "tooLarge" || next.kind === "tooLarge") {
    return { kind: "tooLarge", size: Math.max(sizeOf(old), sizeOf(next)) };
  }
  if (sameSide(old, next)) return { kind: unchanged };
  if (isBinarySide(old) || isBinarySide(next)) {
    return { kind: "binary", oldSize: sizeOf(old), newSize: sizeOf(next) };
  }
  const sideText = (side: Side) => (side.kind === "missing" ? null : textOf(side));
  return { kind: "diff", patch: gitPatch(oldPath, newPath, sideText(old), sideText(next)) };
}

// A git-style unified patch; null is a side that doesn't exist.
export function gitPatch(
  oldPath: string,
  newPath: string,
  old: string | null,
  next: string | null,
): string {
  let out = `diff --git a/${oldPath} b/${newPath}\n`;
  if (old === null && next !== null) out += "new file mode 100644\n";
  else if (old !== null && next === null) out += "deleted file mode 100644\n";
  else if (oldPath !== newPath) out += `rename from ${oldPath}\nrename to ${newPath}\n`;
  const oldText = old ?? "";
  const newText = next ?? "";
  if (oldText === newText) return out;
  out += `--- ${old === null ? "/dev/null" : `a/${oldPath}`}\n`;
  out += `+++ ${next === null ? "/dev/null" : `b/${newPath}`}\n`;
  const { hunks } = structuredPatch(oldPath, newPath, oldText, newText, "", "", {
    context: CONTEXT_LINES,
  });
  for (const hunk of hunks) {
    out += `@@ -${range(hunk.oldStart, hunk.oldLines)} +${range(hunk.newStart, hunk.newLines)} @@\n`;
    for (const line of hunk.lines) out += `${line}\n`;
  }
  return out;
}

// What a file tab with no diff shows of a file read with MAX_FILE_BYTES as its limit.
export function fileText(side: Side): FileText {
  if (side.kind === "tooLarge") return { kind: "tooLarge", size: side.size };
  if (isBinarySide(side)) return { kind: "binary", size: sizeOf(side) };
  return { kind: "text", contents: textOf(side) };
}

// Git's own heuristic: a NUL in the first 8000 bytes means binary.
export function looksBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, BINARY_SNIFF_BYTES).includes(0);
}

interface RepoFile {
  readonly dir: string;
  // Relative to `dir`, as git names it.
  readonly path: string;
  readonly status: GitStatus;
}

// What `mode` compares for a changed file: `oldPath` is where the old side lives, a staged
// rename's source.
interface Change {
  readonly oldPath: string;
  readonly untracked: boolean;
}

const locate = (client: FileContentsClient, target: FileTarget, path: string) =>
  Effect.gen(function* () {
    const absolute = yield* planePath(target.root, path);
    if (path === "") return yield* new FileUnreadable({ message: `${path} isn't a file` });
    const owner = path.split("/").includes(".git") ? undefined : repoOf(target, absolute);
    if (!owner || owner.status === null) return { path: absolute, repo: null };
    const folder = absolute.slice(0, absolute.lastIndexOf("/"));
    const name = absolute.slice(folder.length + 1);
    const listed = yield* client.fs.list({ path: folder }).pipe(Effect.mapError(describe(path)));
    if (listed.entries.some((entry) => entry.name === name && entry.ignored)) {
      return { path: absolute, repo: null };
    }
    if (owner.status === undefined) {
      const name = owner.path.slice(target.root.replace(/\/$/, "").length + 1) || owner.path;
      const message = owner.error ?? `git status of ${name} isn't known yet`;
      return yield* new FileUnreadable({ message });
    }
    const repo: RepoFile = {
      dir: owner.path,
      path: absolute.slice(owner.path.length + 1),
      status: owner.status,
    };
    return { path: absolute, repo };
  });

// The member repo holding `path`, the innermost when they nest.
const repoOf = (target: FileTarget, path: string) =>
  target.repos
    .filter((repo) => path.startsWith(`${repo.path.replace(/\/$/, "")}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];

function changeOf(repo: RepoFile, mode: FileTabMode): Change | null {
  const untracked = repo.status.untracked.some(
    (entry) => entry === repo.path || (entry.endsWith("/") && repo.path.startsWith(entry)),
  );
  if (untracked) return mode === "index" ? null : { oldPath: repo.path, untracked: true };
  const staged = repo.status.staged.find((c) => c.path === repo.path);
  const unstaged = repo.status.unstaged.some((c) => c.path === repo.path);
  const changed =
    mode === "index" ? !!staged : mode === "worktree" ? unstaged : !!staged || unstaged;
  if (!changed) return null;
  const oldPath = mode === "worktree" ? repo.path : (staged?.from ?? repo.path);
  return { oldPath, untracked: false };
}

const sides = (
  client: FileContentsClient,
  absolute: string,
  repo: RepoFile,
  change: Change,
  mode: FileTabMode,
  limit: number | null,
) =>
  Effect.gen(function* () {
    const disk = () => readDisk(client, absolute, limit);
    if (change.untracked) return [MISSING, yield* disk()] as const;
    const head = () => readRevision(client, repo.dir, change.oldPath, "head", limit);
    const index = () => readRevision(client, repo.dir, repo.path, "index", limit);
    const [old, next] =
      mode === "index" ? [head, index] : mode === "worktree" ? [index, disk] : [head, disk];
    return [yield* old(), yield* next()] as const;
  }).pipe(Effect.mapError(describe(repo.path)));

const plainUnlessGone = (client: FileContentsClient, absolute: string, path: string) =>
  readDisk(client, absolute, 0).pipe(
    Effect.mapError(describe(path)),
    Effect.flatMap((side) =>
      side.kind === "missing" ? gone(path) : Effect.succeed({ kind: "plain" } as const),
    ),
  );

const readDisk = (client: FileContentsClient, path: string, maxBytes: number | null) =>
  toSide(client.fs.read({ path, maxBytes }));

const readRevision = (
  client: FileContentsClient,
  repo: string,
  path: string,
  rev: "head" | "index",
  maxBytes: number | null,
) => toSide(client.git.show({ repo, path, rev, maxBytes }));

// A blob as a diff side: NOT_FOUND is a side that doesn't exist.
const toSide = (blob: Effect.Effect<Blob, CallError>): Effect.Effect<Side, CallError> =>
  blob.pipe(
    Effect.map(
      (blob): Side =>
        blob.data === null
          ? { kind: "tooLarge", size: blob.size }
          : { kind: "bytes", bytes: fromBase64(blob.data) },
    ),
    Effect.catchIf(isNotFound, () => Effect.succeed(MISSING)),
  );

const isNotFound = (error: CallError) =>
  error instanceof RpcError && error.data?.code === "NOT_FOUND";

// NOT_FOUND names `path`; anything else is the daemon's message.
const describe = (path: string) => (error: CallError) =>
  new FileUnreadable({ message: isNotFound(error) ? goneMessage(path) : error.message });

const gone = (path: string) => Effect.fail(new FileUnreadable({ message: goneMessage(path) }));

const goneMessage = (path: string) => `${path} no longer exists`;

// `path` under `root`, refusing anything that would leave the plane.
const planePath = (root: string, path: string) => {
  const parts = path.split("/");
  if (
    path.startsWith("/") ||
    (path !== "" && parts.some((p) => p === "" || p === "." || p === ".."))
  ) {
    return Effect.fail(new FileUnreadable({ message: `${path} isn't a path inside the plane` }));
  }
  const base = root.replace(/\/$/, "");
  return Effect.succeed(path === "" ? base : `${base}/${path}`);
};

function fromBase64(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const textOf = (side: Side) => (side.kind === "bytes" ? decode(side) : "");

const MISSING: Side = { kind: "missing" };

const BINARY_SNIFF_BYTES = 8000;

const CONTEXT_LINES = 3;

const sizeOf = (side: Side) =>
  side.kind === "bytes" ? side.bytes.length : side.kind === "tooLarge" ? side.size : 0;

const isBinarySide = (side: Side) => side.kind === "bytes" && looksBinary(side.bytes);

const decode = (side: { readonly bytes: Uint8Array }) => new TextDecoder().decode(side.bytes);

function sameSide(a: Side, b: Side): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind !== "bytes" || b.kind !== "bytes") return true;
  return a.bytes.length === b.bytes.length && a.bytes.every((byte, i) => byte === b.bytes[i]);
}

// A hunk range as git writes it: the count is left out when it is 1, and an empty
// side starts at the line before it.
function range(start: number, lines: number): string {
  const from = lines === 0 ? start - 1 : start;
  return lines === 1 ? `${from}` : `${Math.max(from, 0)},${lines}`;
}
