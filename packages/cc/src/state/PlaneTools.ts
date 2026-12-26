import type { FsChanged, FsEntry, GitRepo, GitStatus } from "@bitplane/protocol/schema";
import { Effect, Scope, Semaphore, Stream, SubscriptionRef } from "effect";
import type { DaemonClient } from "../clients/DaemonClient";

// The calls on a daemon connection that the tool panel uses.
export interface PlaneToolsClient {
  readonly fs: Pick<DaemonClient["fs"], "list" | "watch" | "changed">;
  readonly git: Pick<DaemonClient["git"], "status" | "watch" | "changed">;
}

// The plane the tool panel shows: its root and its members' worktrees, absolute or
// relative to the root.
export interface ToolTarget {
  readonly planeId: string;
  readonly root: string;
  readonly members: readonly string[];
  // The plane-relative paths of its open file tabs, whose folders are watched too.
  readonly files?: readonly string[];
}

export type RepoState =
  | { readonly kind: "ready"; readonly status: GitStatus }
  | { readonly kind: "missing" }
  | { readonly kind: "failed"; readonly message: string };

export interface Repo {
  readonly name: string;
  readonly path: string;
  readonly state: RepoState;
}

export type SourceControlData =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "ready"; readonly repos: readonly Repo[] };

// Listings are keyed by plane-relative folder, "" for the root.
export interface FilesData {
  readonly listings: ReadonlyMap<string, readonly FsEntry[]>;
  // Why the root couldn't be listed.
  readonly error: string | null;
  // Why other folders couldn't be listed.
  readonly errors: ReadonlyMap<string, string>;
  // The tree's expanded folders as tree paths ("dir/"); undefined until first set.
  readonly expanded: readonly string[] | undefined;
}

export interface PlaneToolsData {
  readonly target: ToolTarget | null;
  readonly sourceControl: SourceControlData;
  readonly files: FilesData;
  // Plane-relative path of an open file tab → a count bumped whenever its folder or repo
  // changes, or a connection starts.
  readonly fileVersions: ReadonlyMap<string, number>;
}

export type PlaneTools = Effect.Success<typeof makePlaneTools>;

// The target's member repos, at absolute paths.
export const repoPaths = (target: ToolTarget) => target.members.map((m) => join(target.root, m));

// The shown plane's git status and folder listings on one host, kept current
// by watches that every connection sends again.
export const makePlaneTools = Effect.gen(function* () {
  const ref = yield* SubscriptionRef.make<PlaneToolsData>(empty(null));
  const listings = yield* Semaphore.make(MAX_LISTINGS);
  const watchLock = yield* Semaphore.make(1);
  let conn: Connection | undefined;
  // Bumped whenever the target changes, so replies for an earlier one are dropped.
  let generation = 0;
  // Folders listed or being listed for the current target.
  const listed = new Set<string>();
  // The latest listing asked for each folder; an older reply that lands later is dropped.
  const listSeq = new Map<string, number>();
  // The latest git status asked for, and the last git.changed of each repo, both counted
  // from `gitCount`: a status read before a repo's change doesn't overwrite it.
  let statusSeq = 0;
  let gitCount = 0;
  const lastGitChange = new Map<string, number>();
  // Each plane's expanded folders, kept while it isn't shown.
  const expandedOf = new Map<string, readonly string[]>();

  const current = () => SubscriptionRef.get(ref);
  const update = (f: (data: PlaneToolsData) => PlaneToolsData) => SubscriptionRef.update(ref, f);
  const bump = (touched: (path: string) => boolean) =>
    update((data) => {
      const files = data.target?.files ?? [];
      if (!files.some(touched)) return data;
      const fileVersions = new Map(data.fileVersions);
      for (const path of files)
        if (touched(path)) fileVersions.set(path, (fileVersions.get(path) ?? 0) + 1);
      return { ...data, fileVersions };
    });
  const updateFiles = (f: (files: FilesData) => FilesData) =>
    update((data) => ({ ...data, files: f(data.files) }));

  const readGit = (c: Connection, gen = generation) =>
    Effect.gen(function* () {
      const { target } = yield* current();
      if (!target || gen !== generation) return;
      const paths = repoPaths(target);
      const seq = ++statusSeq;
      const since = gitCount;
      const reply = yield* Effect.result(c.client.git.status({ paths }));
      if (gen !== generation || conn !== c || seq !== statusSeq) return;
      if (reply._tag === "Failure") {
        yield* update((data) => ({
          ...data,
          sourceControl: { kind: "error", message: reply.failure.message },
        }));
      } else {
        yield* update((data) => {
          const shown = data.sourceControl.kind === "ready" ? data.sourceControl.repos : [];
          const repos = reply.success.repos.map((repo) => {
            const newer = (lastGitChange.get(repo.path) ?? 0) > since;
            return (newer && shown.find((r) => r.path === repo.path)) || toRepo(target.root, repo);
          });
          return { ...data, sourceControl: { kind: "ready", repos } };
        });
        yield* bump(() => true);
      }
      // Watched after a failure too: the repos' next change reads the status again.
      yield* quiet(c.client.git.watch({ paths }));
    });

  const list = (c: Connection, dir: string, gen = generation) => {
    listed.add(dir);
    const seq = (listSeq.get(dir) ?? 0) + 1;
    listSeq.set(dir, seq);
    return Effect.gen(function* () {
      const { target } = yield* current();
      if (!target || gen !== generation) return;
      const reply = yield* Effect.result(
        listings.withPermit(c.client.fs.list({ path: join(target.root, dir) })),
      );
      if (gen !== generation || conn !== c || listSeq.get(dir) !== seq) return;
      if (reply._tag === "Failure") {
        listed.delete(dir);
        const message = reply.failure.message;
        yield* updateFiles((files) => ({
          ...files,
          listings: without(files.listings, dir),
          ...(dir === ""
            ? { error: message }
            : { errors: new Map(files.errors).set(dir, message) }),
        }));
      } else {
        yield* updateFiles((files) => ({
          ...files,
          listings: new Map(files.listings).set(dir, reply.success.entries),
          errors: without(files.errors, dir),
          ...(dir === "" ? { error: null } : {}),
        }));
      }
      yield* sendFsWatch(c);
    }).pipe(Effect.forkIn(c.scope), Effect.asVoid);
  };

  // The root, plus every wanted folder that has a listing.
  const sendFsWatch = (c: Connection) =>
    watchLock.withPermit(
      Effect.gen(function* () {
        const { target, files } = yield* current();
        const listedDirs = wanted(files).filter((dir) => dir !== "" && files.listings.has(dir));
        const dirs = target
          ? new Set(["", ...listedDirs, ...(target.files ?? []).map(folderOf)])
          : [];
        const paths = target ? [...dirs].map((dir) => join(target.root, dir)) : [];
        const key = paths.join("\0");
        if (conn !== c || c.fsScope === key) return;
        c.fsScope = key;
        yield* quiet(c.client.fs.watch({ paths }));
      }),
    );

  const listWanted = (c: Connection, all: boolean) =>
    Effect.gen(function* () {
      const { target, files } = yield* current();
      if (!target) return;
      const dirs = all ? new Set([...wanted(files), ...listed]) : wanted(files);
      for (const dir of dirs) if (all || !listed.has(dir)) yield* list(c, dir);
    });

  const load = (c: Connection) =>
    Effect.gen(function* () {
      yield* Effect.forkIn(readGit(c, generation), c.scope);
      yield* listWanted(c, true);
      yield* sendFsWatch(c);
    });

  const onGitChanged = (c: Connection, repo: GitRepo) =>
    Effect.gen(function* () {
      lastGitChange.set(repo.path, ++gitCount);
      const data = yield* current();
      if (!data.target) return;
      const root = data.target.root;
      const touched = (path: string) => join(root, path).startsWith(`${repo.path}/`);
      if (data.sourceControl.kind === "error") return yield* readGit(c);
      if (data.sourceControl.kind !== "ready") return;
      const repos = data.sourceControl.repos.map((r) =>
        r.path === repo.path ? toRepo(root, repo) : r,
      );
      yield* update((d) => ({ ...d, sourceControl: { kind: "ready", repos } }));
      // Only once the status it brings is in, so file tabs read against it.
      yield* bump(touched);
    });

  const onFsChanged = (c: Connection, event: FsChanged) =>
    Effect.gen(function* () {
      const { target } = yield* current();
      if (!target) return;
      const dir = relative(target.root, event.path);
      if (dir === null) return;
      yield* bump((path) => folderOf(path) === dir);
      if (!event.gone) {
        if (listed.has(dir)) yield* list(c, dir);
        return;
      }
      listed.delete(dir);
      // The daemon dropped it from the scope, so the next one is sent whatever it holds.
      c.fsScope = null;
      yield* updateFiles((files) => ({
        ...files,
        listings: without(files.listings, dir),
        ...(dir === "" ? { error: `${event.path} no longer exists` } : {}),
      }));
    });

  return {
    ref,

    // Serves the shown plane on `client` until the scope closes, which is the connection ending.
    connect: (client: PlaneToolsClient) =>
      Effect.gen(function* () {
        const gitEvents = yield* client.git.changed;
        const fsEvents = yield* client.fs.changed;
        const c: Connection = { client, scope: yield* Scope.Scope, fsScope: "" };
        conn = c;
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (conn === c) conn = undefined;
            listed.clear();
          }),
        );
        yield* Effect.forkScoped(Stream.runForEach(gitEvents, (repo) => onGitChanged(c, repo)));
        yield* Effect.forkScoped(Stream.runForEach(fsEvents, (event) => onFsChanged(c, event)));
        yield* load(c);
      }),

    // Shows `target` from now on, or nothing (and watches nothing) with null.
    show: (target: ToolTarget | null) =>
      Effect.gen(function* () {
        const { target: shown } = yield* current();
        if (sameTarget(shown, target)) {
          if (sameFiles(shown, target)) return;
          yield* update((data) => ({ ...data, target }));
          return conn ? yield* sendFsWatch(conn) : undefined;
        }
        generation++;
        listed.clear();
        yield* SubscriptionRef.set(ref, empty(target, target && expandedOf.get(target.planeId)));
        const c = conn;
        if (!c) return;
        if (target) yield* load(c);
        else {
          yield* quiet(c.client.git.watch({ paths: [] }));
          yield* sendFsWatch(c);
        }
      }),

    // The tree's expanded folders: each one is listed, and watched once listed.
    setExpanded: (expanded: readonly string[]) =>
      Effect.gen(function* () {
        const { target } = yield* current();
        if (target) expandedOf.set(target.planeId, expanded);
        yield* updateFiles((files) => ({ ...files, expanded }));
        const c = conn;
        if (!c) return;
        yield* listWanted(c, false);
        yield* sendFsWatch(c);
      }),

    // Reads git status again.
    refreshGit: Effect.suspend(() => (conn ? readGit(conn) : Effect.void)),

    // Lists every listed and expanded folder again.
    refreshFiles: Effect.suspend(() => (conn ? listWanted(conn, true) : Effect.void)),
  };
});

interface Connection {
  readonly client: PlaneToolsClient;
  readonly scope: Scope.Scope;
  // The fs watch scope last sent on this connection, joined; a new one watches nothing,
  // and null is unknown.
  fsScope: string | null;
}

const MAX_LISTINGS = 4;

const empty = (target: ToolTarget | null, expanded?: readonly string[] | null): PlaneToolsData => ({
  target,
  sourceControl: { kind: "loading" },
  files: { listings: new Map(), error: null, errors: new Map(), expanded: expanded ?? undefined },
  fileVersions: new Map(),
});

// A repo is named by its path in the plane, or by its folder when it's the root or outside.
const toRepo = (root: string, repo: GitRepo): Repo => ({
  name: relative(root, repo.path) || basename(repo.path),
  path: repo.path,
  state: repo.status
    ? { kind: "ready", status: repo.status }
    : repo.gone
      ? { kind: "missing" }
      : { kind: "failed", message: repo.error ?? "git reported nothing for this repo" },
});

// The root and every expanded folder, as listing keys.
const wanted = (files: FilesData) => [
  "",
  ...(files.expanded ?? []).map((path) => path.replace(/\/$/, "")),
];

const sameTarget = (a: ToolTarget | null, b: ToolTarget | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.planeId === b.planeId &&
    a.root === b.root &&
    a.members.join("\0") === b.members.join("\0"));

const sameFiles = (a: ToolTarget | null, b: ToolTarget | null) =>
  (a?.files ?? []).join("\0") === (b?.files ?? []).join("\0");

// The folder holding a plane-relative path, "" for the root.
const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

// `path` under `root`; an absolute `path` stands on its own.
const join = (root: string, path: string) => {
  if (path.startsWith("/")) return path;
  const base = root.replace(/\/$/, "");
  const rest = path.replace(/^\.\/?/, "").replace(/\/$/, "");
  return rest ? `${base}/${rest}` : base;
};

// `path` relative to `root`, or null outside it.
const relative = (root: string, path: string) => {
  const base = root.replace(/\/$/, "");
  if (path === base) return "";
  return path.startsWith(`${base}/`) ? path.slice(base.length + 1) : null;
};

const basename = (path: string) => path.replace(/\/$/, "").split("/").pop() ?? path;

const without = <V>(map: ReadonlyMap<string, V>, key: string): ReadonlyMap<string, V> => {
  if (!map.has(key)) return map;
  const next = new Map(map);
  next.delete(key);
  return next;
};

const quiet = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.ignore(effect.pipe(Effect.tapError((error) => Effect.logDebug(error))));
