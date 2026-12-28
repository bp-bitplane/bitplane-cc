// @vitest-environment node
import type { FsChanged, FsEntry, GitRepo, GitStatus } from "@bitplane/protocol/schema";
import { Deferred, Effect, Exit, PubSub, Scope, Stream, SubscriptionRef } from "effect";
import { RpcError } from "../clients/RpcClient";
import { makePlaneTools, type PlaneToolsClient } from "./PlaneTools";

const PLANE = { planeId: "p", root: "/planes/p", members: ["repos/api", "repos/web"] };

it("reads and watches the shown plane's member repos at absolute paths", async () => {
  const { daemon, data } = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected();
      yield* tools.show(PLANE);
      yield* settle;
      return { daemon, data: yield* SubscriptionRef.get(tools.ref) };
    }),
  );

  expect(daemon.of("git.status")).toEqual([
    { paths: ["/planes/p/repos/api", "/planes/p/repos/web"] },
  ]);
  expect(daemon.of("git.watch")).toEqual([
    { paths: ["/planes/p/repos/api", "/planes/p/repos/web"] },
  ]);
  expect(data.sourceControl).toEqual({
    kind: "ready",
    repos: [
      { name: "repos/api", path: "/planes/p/repos/api", state: { kind: "ready", status: CLEAN } },
      { name: "repos/web", path: "/planes/p/repos/web", state: { kind: "ready", status: CLEAN } },
    ],
  });
});

it("lists the plane root and watches it", async () => {
  const { daemon, files } = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({
        dirs: { "/planes/p": [entry("repos", "directory"), entry("README.md")] },
      });
      yield* tools.show(PLANE);
      yield* settle;
      return { daemon, files: (yield* SubscriptionRef.get(tools.ref)).files };
    }),
  );

  expect(files.listings.get("")).toEqual([entry("repos", "directory"), entry("README.md")]);
  expect(daemon.of("fs.watch")).toEqual([{ paths: ["/planes/p"] }]);
});

it("lists an expanded folder and adds it to the watch scope", async () => {
  const { daemon, files } = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({
        dirs: {
          "/planes/p": [entry("repos", "directory")],
          "/planes/p/repos": [entry("api", "directory")],
        },
      });
      yield* tools.show(PLANE);
      yield* settle;
      yield* tools.setExpanded(["repos/"]);
      yield* settle;
      return { daemon, files: (yield* SubscriptionRef.get(tools.ref)).files };
    }),
  );

  expect(files.listings.get("repos")).toEqual([entry("api", "directory")]);
  expect(daemon.of("fs.watch").at(-1)).toEqual({ paths: ["/planes/p", "/planes/p/repos"] });
});

it("replaces one repo on git.changed", async () => {
  const repos = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected();
      yield* tools.show(PLANE);
      yield* settle;
      const dirty = { ...CLEAN, untracked: ["new.txt"] };
      yield* daemon.gitChanged({
        path: "/planes/p/repos/web",
        status: dirty,
        gone: false,
        error: null,
      });
      const data = yield* SubscriptionRef.get(tools.ref);
      return data.sourceControl.kind === "ready" ? data.sourceControl.repos : [];
    }),
  );

  expect(repos.map((r) => r.state)).toEqual([
    { kind: "ready", status: CLEAN },
    { kind: "ready", status: { ...CLEAN, untracked: ["new.txt"] } },
  ]);
});

it("lists only the changed folder again on fs.changed", async () => {
  const { lists, files } = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({
        dirs: { "/planes/p": [entry("repos", "directory")], "/planes/p/repos": [] },
      });
      yield* tools.show(PLANE);
      yield* tools.setExpanded(["repos/"]);
      yield* settle;
      daemon.reset();
      daemon.dirs["/planes/p/repos"] = [entry("cli", "directory")];
      yield* daemon.fsChanged({ path: "/planes/p/repos", gone: false });
      return { lists: daemon.of("fs.list"), files: (yield* SubscriptionRef.get(tools.ref)).files };
    }),
  );

  expect(lists).toEqual([{ path: "/planes/p/repos" }]);
  expect(files.listings.get("repos")).toEqual([entry("cli", "directory")]);
});

it("shows a root that's gone as the files error", async () => {
  const files = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [] } });
      yield* tools.show(PLANE);
      yield* settle;
      yield* daemon.fsChanged({ path: "/planes/p", gone: true });
      return (yield* SubscriptionRef.get(tools.ref)).files;
    }),
  );

  expect(files.listings.has("")).toBe(false);
  expect(files.error).toBe("/planes/p no longer exists");
});

it("shows a failed listing of another folder on that folder only", async () => {
  const files = await run(
    Effect.gen(function* () {
      const { tools } = yield* connected({
        dirs: {
          "/planes/p": [entry("secret", "directory")],
          "/planes/p/secret": "Permission denied",
        },
      });
      yield* tools.show(PLANE);
      yield* tools.setExpanded(["secret/"]);
      yield* settle;
      return (yield* SubscriptionRef.get(tools.ref)).files;
    }),
  );

  expect(files.error).toBeNull();
  expect(files.errors.get("secret")).toBe("Permission denied");
});

it("shows a failed git.status call as the source control error", async () => {
  const sourceControl = await run(
    Effect.gen(function* () {
      const { tools } = yield* connected({ statusFails: "bp status exited with code 128" });
      yield* tools.show(PLANE);
      yield* settle;
      return (yield* SubscriptionRef.get(tools.ref)).sourceControl;
    }),
  );

  expect(sourceControl).toEqual({ kind: "error", message: "bp status exited with code 128" });
});

it("shows a member that isn't a repo as missing, and one git failed on as failed", async () => {
  const repos = await run(
    Effect.gen(function* () {
      const { tools } = yield* connected({
        repos: {
          "/planes/p/repos/api": { gone: true, status: null },
          "/planes/p/repos/web": { status: null, error: "fatal: bad object" },
        },
      });
      yield* tools.show(PLANE);
      yield* settle;
      const data = yield* SubscriptionRef.get(tools.ref);
      return data.sourceControl.kind === "ready" ? data.sourceControl.repos : [];
    }),
  );

  expect(repos.map((r) => r.state)).toEqual([
    { kind: "missing" },
    { kind: "failed", message: "fatal: bad object" },
  ]);
});

it("clears the old plane and replaces both scopes when another plane is shown", async () => {
  const { daemon, data } = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [], "/planes/q": [] } });
      yield* tools.show(PLANE);
      yield* settle;
      daemon.reset();
      yield* tools.show({ planeId: "q", root: "/planes/q", members: ["web"] });
      yield* settle;
      return { daemon, data: yield* SubscriptionRef.get(tools.ref) };
    }),
  );

  expect(data.target?.planeId).toBe("q");
  expect(daemon.of("git.watch")).toEqual([{ paths: ["/planes/q/web"] }]);
  expect(daemon.of("fs.watch")).toEqual([{ paths: ["/planes/q"] }]);
  expect(data.files.listings.get("")).toEqual([]);
});

it("watches nothing once no plane is shown", async () => {
  const { daemon, data } = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [] } });
      yield* tools.show(PLANE);
      yield* settle;
      yield* tools.show(null);
      yield* settle;
      return { daemon, data: yield* SubscriptionRef.get(tools.ref) };
    }),
  );

  expect(daemon.of("git.watch").at(-1)).toEqual({ paths: [] });
  expect(daemon.of("fs.watch").at(-1)).toEqual({ paths: [] });
  expect(data.target).toBeNull();
});

it("reads and watches again on a new connection, keeping the old data until then", async () => {
  const { before, during, after, second } = await run(
    Effect.gen(function* () {
      const tools = yield* makePlaneTools;
      const first = yield* fakeDaemon({ dirs: { "/planes/p": [entry("a")] } });
      const conn = yield* connection(() => tools.connect(first.client));
      yield* tools.show(PLANE);
      yield* tools.setExpanded([]);
      yield* settle;
      const before = yield* SubscriptionRef.get(tools.ref);
      yield* conn.drop;
      const during = yield* SubscriptionRef.get(tools.ref);
      const second = yield* fakeDaemon({ dirs: { "/planes/p": [entry("b")] } });
      yield* connection(() => tools.connect(second.client));
      yield* settle;
      return { before, during, after: yield* SubscriptionRef.get(tools.ref), second };
    }),
  );

  expect(during).toEqual(before);
  expect(second.of("git.status")).toHaveLength(1);
  expect(second.of("git.watch")).toEqual([
    { paths: ["/planes/p/repos/api", "/planes/p/repos/web"] },
  ]);
  expect(second.of("fs.watch")).toEqual([{ paths: ["/planes/p"] }]);
  expect(after.files.listings.get("")).toEqual([entry("b")]);
});

it("runs at most 4 listings at once", async () => {
  const max = await run(
    Effect.gen(function* () {
      const dirs = Object.fromEntries(
        ["", "/a", "/b", "/c", "/d", "/e", "/f"].map((d) => [`/planes/p${d}`, []]),
      );
      const { tools, daemon } = yield* connected({ dirs, holdLists: true });
      yield* tools.show(PLANE);
      yield* tools.setExpanded(["a/", "b/", "c/", "d/", "e/", "f/"]);
      yield* settle;
      yield* daemon.releaseLists;
      return daemon.maxListing();
    }),
  );

  expect(max).toBe(4);
});

it("drops a listing that comes back after another plane is shown", async () => {
  const data = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({
        dirs: { "/planes/p": [entry("old")], "/planes/q": [entry("new")] },
        holdLists: true,
      });
      yield* tools.show(PLANE);
      yield* settle;
      yield* tools.show({ planeId: "q", root: "/planes/q", members: [] });
      yield* settle;
      yield* daemon.releaseLists;
      return yield* SubscriptionRef.get(tools.ref);
    }),
  );

  expect(data.files.listings.get("")).toEqual([entry("new")]);
});

it("keeps the newer listing when an older one for the same folder lands last", async () => {
  const listing = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [] }, holdLists: true });
      yield* tools.show(PLANE);
      yield* daemon.releaseList(0);
      daemon.dirs["/planes/p"] = [entry("old")];
      yield* daemon.fsChanged({ path: "/planes/p", gone: false });
      daemon.dirs["/planes/p"] = [entry("new")];
      yield* daemon.fsChanged({ path: "/planes/p", gone: false });
      yield* daemon.releaseList(2);
      yield* daemon.releaseList(1);
      return (yield* SubscriptionRef.get(tools.ref)).files.listings.get("");
    }),
  );

  expect(listing).toEqual([entry("new")]);
});

it("keeps a git.changed that lands while an older git status is read", async () => {
  const repos = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({ holdStatus: true });
      yield* tools.show(PLANE);
      yield* daemon.releaseStatus(0);
      yield* tools.refreshGit.pipe(Effect.forkScoped);
      yield* settle;
      const dirty = { ...CLEAN, untracked: ["new.txt"] };
      yield* daemon.gitChanged({
        path: "/planes/p/repos/web",
        status: dirty,
        gone: false,
        error: null,
      });
      yield* daemon.releaseStatus(1);
      const data = yield* SubscriptionRef.get(tools.ref);
      return data.sourceControl.kind === "ready" ? data.sourceControl.repos : [];
    }),
  );

  expect(repos.map((r) => r.state)).toEqual([
    { kind: "ready", status: CLEAN },
    { kind: "ready", status: { ...CLEAN, untracked: ["new.txt"] } },
  ]);
});

it("watches the root again once it's listed after being gone", async () => {
  const watches = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [] } });
      yield* tools.show(PLANE);
      yield* settle;
      yield* daemon.fsChanged({ path: "/planes/p", gone: true });
      daemon.reset();
      yield* tools.refreshFiles;
      yield* settle;
      return daemon.of("fs.watch");
    }),
  );

  expect(watches).toEqual([{ paths: ["/planes/p"] }]);
});

it("watches the repos after a failed git status, and reads it again on their next change", async () => {
  const { watches, sourceControl } = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({ statusFails: "git is busy" });
      yield* tools.show(PLANE);
      yield* settle;
      const watches = daemon.of("git.watch");
      daemon.failing.status = undefined;
      yield* daemon.gitChanged({
        path: "/planes/p/repos/api",
        status: CLEAN,
        gone: false,
        error: null,
      });
      return { watches, sourceControl: (yield* SubscriptionRef.get(tools.ref)).sourceControl };
    }),
  );

  expect(watches).toEqual([{ paths: ["/planes/p/repos/api", "/planes/p/repos/web"] }]);
  expect(sourceControl.kind).toBe("ready");
});

it("keeps a plane's expanded folders while it isn't shown", async () => {
  const expanded = await run(
    Effect.gen(function* () {
      const { tools } = yield* connected({ dirs: { "/planes/p": [], "/planes/p/repos": [] } });
      yield* tools.show(PLANE);
      yield* tools.setExpanded(["repos/"]);
      yield* tools.show(null);
      yield* tools.show(PLANE);
      return (yield* SubscriptionRef.get(tools.ref)).files.expanded;
    }),
  );

  expect(expanded).toEqual(["repos/"]);
});

describe("open file tabs", () => {
  const TABS = { ...PLANE, files: ["repos/api/src/a.ts", "README.md", "repos/web/b.ts"] };

  it("watches their folders without listing them", async () => {
    const daemon = await run(
      Effect.gen(function* () {
        const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [] } });
        yield* tools.show(TABS);
        yield* settle;
        return daemon;
      }),
    );

    expect(daemon.of("fs.watch").at(-1)).toEqual({
      paths: ["/planes/p", "/planes/p/repos/api/src", "/planes/p/repos/web"],
    });
    expect(daemon.of("fs.list")).toEqual([{ path: "/planes/p" }]);
  });

  it("drops a closed tab's folder from the scope and keeps the plane's data", async () => {
    const daemon = await run(
      Effect.gen(function* () {
        const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [] } });
        yield* tools.show(TABS);
        yield* settle;
        yield* tools.show({ ...PLANE, files: ["README.md"] });
        yield* settle;
        return daemon;
      }),
    );

    expect(daemon.of("fs.watch").at(-1)).toEqual({ paths: ["/planes/p"] });
    expect(daemon.of("git.status")).toHaveLength(1);
    expect(daemon.of("fs.list")).toHaveLength(1);
  });

  it("bumps the version of the files a change touches, and only theirs", async () => {
    const versions = await run(
      Effect.gen(function* () {
        const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [] } });
        yield* tools.show(TABS);
        yield* settle;
        const before = (yield* SubscriptionRef.get(tools.ref)).fileVersions;
        yield* daemon.fsChanged({ path: "/planes/p/repos/api/src", gone: false });
        const afterFs = (yield* SubscriptionRef.get(tools.ref)).fileVersions;
        yield* daemon.gitChanged({
          path: "/planes/p/repos/web",
          status: CLEAN,
          gone: false,
          error: null,
        });
        const afterGit = (yield* SubscriptionRef.get(tools.ref)).fileVersions;
        return { before, afterFs, afterGit };
      }),
    );

    const v = (map: ReadonlyMap<string, number>, path: string) => map.get(path) ?? 0;
    expect(v(versions.afterFs, "repos/api/src/a.ts")).toBe(
      v(versions.before, "repos/api/src/a.ts") + 1,
    );
    expect(v(versions.afterFs, "README.md")).toBe(v(versions.before, "README.md"));
    expect(v(versions.afterGit, "repos/web/b.ts")).toBe(v(versions.afterFs, "repos/web/b.ts") + 1);
    expect(v(versions.afterGit, "repos/api/src/a.ts")).toBe(
      v(versions.afterFs, "repos/api/src/a.ts"),
    );
  });
});

it("bumps a file's version only once its repo's new status is in", async () => {
  const seen = await run(
    Effect.gen(function* () {
      const { tools, daemon } = yield* connected({ dirs: { "/planes/p": [] } });
      yield* tools.show({ ...PLANE, files: ["repos/web/b.ts"] });
      yield* settle;
      const states: Array<{ version: number; untracked: readonly string[] }> = [];
      yield* Effect.forkScoped(
        Stream.runForEach(SubscriptionRef.changes(tools.ref), (data) =>
          Effect.sync(() => {
            const web =
              data.sourceControl.kind === "ready" ? data.sourceControl.repos[1] : undefined;
            const untracked = web?.state.kind === "ready" ? web.state.status.untracked : [];
            states.push({ version: data.fileVersions.get("repos/web/b.ts") ?? 0, untracked });
          }),
        ),
      );
      yield* settle;
      const before = states.at(-1)?.version ?? 0;
      const dirty = { ...CLEAN, untracked: ["b.ts"] };
      yield* daemon.gitChanged({
        path: "/planes/p/repos/web",
        status: dirty,
        gone: false,
        error: null,
      });
      return states.filter((state) => state.version > before);
    }),
  );

  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((state) => state.untracked.includes("b.ts"))).toBe(true);
});

// PlaneTools on one connection to a fake daemon.
const connected = (options: FakeOptions = {}) =>
  Effect.gen(function* () {
    const tools = yield* makePlaneTools;
    const daemon = yield* fakeDaemon(options);
    const conn = yield* connection(() => tools.connect(daemon.client));
    return { tools, daemon, conn };
  });

interface FakeOptions {
  // Folder (absolute) → its entries, or the message its listing fails with.
  readonly dirs?: Record<string, readonly FsEntry[] | string>;
  // Repo path → what `git.status` says about it; a clean status by default.
  readonly repos?: Record<string, Partial<GitRepo>>;
  // Fails `git.status` itself.
  readonly statusFails?: string;
  // Holds every `fs.list` until released.
  readonly holdLists?: boolean;
  // Holds every `git.status` until released.
  readonly holdStatus?: boolean;
}

const CLEAN: GitStatus = {
  head: { kind: "branch", name: "main" },
  tracking: null,
  staged: [],
  unstaged: [],
  untracked: [],
};

// A daemon's fs and git calls, played by the test.
const fakeDaemon = (options: FakeOptions) =>
  Effect.gen(function* () {
    const gitChanged = yield* PubSub.unbounded<GitRepo>();
    const fsChanged = yield* PubSub.unbounded<FsChanged>();
    const calls: Array<{ method: string; params: unknown }> = [];
    const dirs = { ...options.dirs };
    const repos = { ...options.repos };
    const held: Array<Deferred.Deferred<void>> = [];
    const heldStatus: Array<Deferred.Deferred<void>> = [];
    const failing = { status: options.statusFails };
    let listing = 0;
    let maxListing = 0;
    const subscribe = <A>(pubsub: PubSub.PubSub<A>) =>
      Effect.map(PubSub.subscribe(pubsub), Stream.fromSubscription);
    const rpcError = (message: string) => new RpcError({ code: -32000, message, data: null });

    const client: PlaneToolsClient = {
      fs: {
        list: ({ path }) =>
          Effect.gen(function* () {
            calls.push({ method: "fs.list", params: { path } });
            // What the folder holds when it's listed, whenever the reply lands.
            const entries = dirs[path];
            listing++;
            maxListing = Math.max(maxListing, listing);
            if (options.holdLists) {
              const gate = yield* Deferred.make<void>();
              held.push(gate);
              yield* Deferred.await(gate);
            }
            listing--;
            if (entries === undefined) return yield* rpcError(`${path} not found`);
            if (typeof entries === "string") return yield* rpcError(entries);
            return { entries: [...entries] };
          }),
        watch: (params) =>
          Effect.sync(() => {
            calls.push({ method: "fs.watch", params });
          }),
        changed: subscribe(fsChanged),
      },
      git: {
        status: (params) =>
          Effect.gen(function* () {
            calls.push({ method: "git.status", params });
            const failure = failing.status;
            const read = params.paths.map((path) => ({
              path,
              gone: false,
              error: null,
              status: CLEAN,
              ...repos[path],
            }));
            if (options.holdStatus) {
              const gate = yield* Deferred.make<void>();
              heldStatus.push(gate);
              yield* Deferred.await(gate);
            }
            if (failure) return yield* rpcError(failure);
            return { repos: read };
          }),
        watch: (params) =>
          Effect.sync(() => {
            calls.push({ method: "git.watch", params });
          }),
        changed: subscribe(gitChanged),
      },
    };

    return {
      client,
      calls,
      dirs,
      repos,
      of: (method: string) => calls.filter((c) => c.method === method).map((c) => c.params),
      reset: () => {
        calls.length = 0;
      },
      maxListing: () => maxListing,
      failing,
      // Lets the `index`th held `fs.list` or `git.status` reply.
      releaseList: (index: number) => release(held, index),
      releaseStatus: (index: number) => release(heldStatus, index),
      releaseLists: Effect.gen(function* () {
        while (held.length > 0 || listing > 0) {
          for (const gate of held.splice(0)) yield* Deferred.succeed(gate, undefined);
          yield* settle;
        }
      }),
      gitChanged: (repo: GitRepo) => Effect.andThen(PubSub.publish(gitChanged, repo), settle),
      fsChanged: (event: FsChanged) => Effect.andThen(PubSub.publish(fsChanged, event), settle),
    };
  });

const entry = (name: string, kind: FsEntry["kind"] = "file", ignored = false): FsEntry => ({
  name,
  kind,
  ignored,
});

// A connection: a scope whose close is the connection dropping.
const connection = (connect: () => Effect.Effect<void, never, Scope.Scope>) =>
  Effect.gen(function* () {
    const scope = yield* Scope.make();
    yield* connect().pipe(Scope.provide(scope));
    return { drop: Effect.andThen(Scope.close(scope, Exit.void), settle) };
  });

const release = (gates: Array<Deferred.Deferred<void>>, index: number) =>
  Effect.gen(function* () {
    while (gates.length <= index) yield* Effect.yieldNow;
    yield* Deferred.succeed(gates[index] as Deferred.Deferred<void>, undefined);
    yield* settle;
  });

const settle = Effect.gen(function* () {
  for (let i = 0; i < 20; i++) yield* Effect.yieldNow;
});

function run<A, E>(effect: Effect.Effect<A, E, Scope.Scope>): Promise<A> {
  return Effect.runPromise(effect.pipe(Effect.scoped, Effect.timeout("2 seconds")));
}
