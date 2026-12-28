// @vitest-environment node
import type { SettingsSetParams } from "@bitplane/protocol/schema";
import { Effect, SubscriptionRef } from "effect";
import { SettingsChanged, SettingsInvalid } from "../clients/rpcMethods";
import { ENV, SHELL, withEdit } from "../settings/host/draft";
import { settingsReply } from "../test/settingsData";
import { isLocked, makeHostSettings, type SettingsCalls } from "./hostSettings";

const DOC = { env: { PATH: "/bin" }, terminal: { shell: "/bin/zsh" } };

it("saves the edits as ops against the revision it read", async () => {
  const sent: SettingsSetParams[] = [];
  const saved = settingsReply({ ...DOC, terminal: { shell: "/bin/fish" } }, { revision: "r2" });
  const page = await run(
    {
      get: Effect.succeed(settingsReply(DOC, { revision: "r1" })),
      set: (params) =>
        Effect.sync(() => {
          sent.push(params);
          return saved;
        }),
    },
    (host) =>
      Effect.gen(function* () {
        yield* host.load;
        yield* host.setEdits(withEdit(DOC, {}, SHELL, "/bin/fish"));
        yield* host.save;
      }),
  );

  expect(sent).toEqual([
    { revision: "r1", ops: [{ op: "set", path: ["terminal", "shell"], value: "/bin/fish" }] },
  ]);
  expect(page.settings).toBe(saved);
  expect(page.edits).toEqual({});
});

it("reads the file again when it changed, and keeps the edits it didn't touch", async () => {
  const changed = { ...DOC, env: { PATH: "/opt/bin" } };
  let reads = 0;
  const page = await run(
    {
      get: Effect.sync(() =>
        settingsReply(reads++ === 0 ? DOC : changed, { revision: `r${reads}` }),
      ),
      set: () => Effect.fail(new SettingsChanged({ message: "changed", detail: null })),
    },
    (host) =>
      Effect.gen(function* () {
        yield* host.load;
        let edits = withEdit(DOC, {}, SHELL, "/bin/fish");
        edits = withEdit(DOC, edits, [...ENV, "PATH"], "/usr/bin");
        yield* host.setEdits(edits);
        yield* host.save;
      }),
  );

  expect(page.settings?.file.document).toEqual(changed);
  expect(page.edits).toEqual(withEdit(changed, {}, SHELL, "/bin/fish"));
  expect(page.conflict).toBe(true);
  expect(page.saving).toBe(false);
});

it("flags a conflict when a reopen reads a file that changed under the draft", async () => {
  const changed = { ...DOC, env: { PATH: "/opt/bin" } };
  let reads = 0;
  const page = await run(
    {
      get: Effect.sync(() => settingsReply(reads++ === 0 ? DOC : changed)),
      set: () => Effect.die("not saved"),
    },
    (host) =>
      Effect.gen(function* () {
        yield* host.load;
        let edits = withEdit(DOC, {}, SHELL, "/bin/fish");
        edits = withEdit(DOC, edits, [...ENV, "PATH"], "/usr/bin");
        yield* host.setEdits(edits);
        yield* host.load;
      }),
  );

  expect(page.edits).toEqual(withEdit(changed, {}, SHELL, "/bin/fish"));
  expect(page.conflict).toBe(true);
});

it("keeps quiet on a reopen when the file didn't change under the draft", async () => {
  const page = await run(
    { get: Effect.succeed(settingsReply(DOC)), set: () => Effect.die("not saved") },
    (host) =>
      Effect.gen(function* () {
        yield* host.load;
        yield* host.setEdits(withEdit(DOC, {}, SHELL, "/bin/fish"));
        yield* host.load;
      }),
  );

  expect(page.edits).toEqual(withEdit(DOC, {}, SHELL, "/bin/fish"));
  expect(page.conflict).toBe(false);
});

it("marks the field of the op a save was refused for", async () => {
  const page = await run(
    {
      get: Effect.succeed(settingsReply(DOC)),
      set: () =>
        Effect.fail(new SettingsInvalid({ message: "env must be a table", detail: { op: 1 } })),
    },
    (host) =>
      Effect.gen(function* () {
        yield* host.load;
        let edits = withEdit(DOC, {}, SHELL, "/bin/fish");
        edits = withEdit(DOC, edits, [...ENV, "HOME"], "/home/me");
        yield* host.setEdits(edits);
        yield* host.save;
      }),
  );

  expect(page.invalid).toEqual({ path: ["env", "HOME"], message: "env must be a table" });
  expect(page.edits).not.toEqual({});
});

it("locks a file that loads nothing, and won't save over it", async () => {
  const sent: SettingsSetParams[] = [];
  const unloadable = settingsReply(null, {
    file: { status: { invalid: { line: 1, col: 3, message: "bad" } }, document: null },
  });
  const page = await run(
    {
      get: Effect.succeed(unloadable),
      set: (params) =>
        Effect.sync(() => {
          sent.push(params);
          return unloadable;
        }),
    },
    (host) =>
      Effect.gen(function* () {
        yield* host.load;
        yield* host.setEdits(withEdit(null, {}, SHELL, "/bin/fish"));
        yield* host.save;
      }),
  );

  expect(isLocked(page)).toBe(true);
  expect(sent).toEqual([]);
});

it("keeps what it read when a later read fails", async () => {
  let reads = 0;
  const page = await run(
    {
      get: Effect.suspend(() =>
        reads++ === 0
          ? Effect.succeed(settingsReply(DOC))
          : Effect.fail(new SettingsChanged({ message: "gone", detail: null })),
      ),
      set: () => Effect.die("unused"),
    },
    (host) => Effect.andThen(host.load, host.load),
  );

  expect(page.settings?.file.document).toEqual(DOC);
  expect(page.loadError).toBe("gone");
});

type Host = Effect.Success<ReturnType<typeof makeHostSettings>>;

async function run(calls: SettingsCalls, f: (host: Host) => Effect.Effect<void>) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const host = yield* makeHostSettings(calls);
      yield* f(host);
      return yield* SubscriptionRef.get(host.ref);
    }),
  );
}
