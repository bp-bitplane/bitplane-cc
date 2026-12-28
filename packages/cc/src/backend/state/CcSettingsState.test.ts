// @vitest-environment node
import { DEFAULT_ACCENT } from "@bitplane/ui/accent";
import { Effect, Layer, Ref, SubscriptionRef } from "effect";
import { CcSettingsFile, CcSettingsFileError } from "./CcSettingsFile";
import { CcSettingsState, DefaultCcSettingsState } from "./CcSettingsState";
import { jsonSettingsFile } from "./jsonSettingsFile";

it("reads a missing file as the defaults", async () => {
  const { value } = await run(null, current);
  expect(value).toEqual({
    path: "/memory",
    format: "JSON",
    file: { status: "missing", document: null },
    accent: DEFAULT_ACCENT,
    defaultAccent: DEFAULT_ACCENT,
    gateways: [],
    warnings: [],
  });
});

it("locks a document that isn't JSON, and refuses to write it", async () => {
  const { value, stored } = await run(
    '{"accent": }',
    Effect.gen(function* () {
      const cc = yield* CcSettingsState;
      const error = yield* Effect.flip(cc.setAccent("#7c8cff"));
      return { error, settings: yield* SubscriptionRef.get(cc.ref) };
    }),
  );
  expect(value.settings.file).toEqual({
    status: { invalid: expect.objectContaining({ message: expect.any(String) }) },
    document: null,
  });
  expect(value.settings.accent).toBe(DEFAULT_ACCENT);
  expect(value.error._tag).toBe("CcSettingsLocked");
  expect(stored).toBe('{"accent": }');
});

it("reads a saved accent", async () => {
  const { value } = await run('{"accent": "#7C8CFF"}', current);
  expect(value.accent).toBe("#7c8cff");
  expect(value.warnings).toEqual([]);
});

it("falls back to the default accent, with a warning, for one that isn't a colour", async () => {
  const { value } = await run('{"accent": "teal"}', current);
  expect(value.accent).toBe(DEFAULT_ACCENT);
  expect(value.warnings).toEqual([
    {
      path: ["accent"],
      kind: "invalidValue",
      message: `accent must be a colour like "${DEFAULT_ACCENT}"; using the default`,
    },
  ]);
});

it("saves an accent, keeping the keys cc doesn't know", async () => {
  const { value, stored } = await run(
    '{"accent": "teal", "editor": {"tabs": 2}}',
    Effect.andThen(
      CcSettingsState.use((cc) => cc.setAccent("#7c8cff")),
      current,
    ),
  );
  expect(value.accent).toBe("#7c8cff");
  expect(value.warnings).toEqual([]);
  expect(JSON.parse(stored ?? "")).toEqual({ accent: "#7c8cff", editor: { tabs: 2 } });
});

it("refuses an accent that isn't a colour", async () => {
  const { value, stored } = await run(
    null,
    Effect.flip(CcSettingsState.use((cc) => cc.setAccent("teal"))),
  );
  expect(value._tag).toBe("CcSettingsRefused");
  expect(stored).toBeNull();
});

it("saves a gateway's name, and removes it", async () => {
  const url = "ws://lab:7420";
  const { value, stored } = await run(
    '{"gateways": {"ws://other:7420": {}}}',
    Effect.gen(function* () {
      const cc = yield* CcSettingsState;
      yield* cc.setGatewayName(url, "  Lab  ");
      const named = yield* SubscriptionRef.get(cc.ref);
      yield* cc.setGatewayName(url, null);
      return { named, unnamed: yield* SubscriptionRef.get(cc.ref) };
    }),
  );
  expect(value.named.gateways).toEqual([
    { url: "ws://other:7420", name: null },
    { url, name: "Lab" },
  ]);
  expect(value.unnamed.gateways).toEqual([
    { url: "ws://other:7420", name: null },
    { url, name: null },
  ]);
  expect(JSON.parse(stored ?? "")).toEqual({ gateways: { "ws://other:7420": {}, [url]: {} } });
});

it("renames a gateway saved with a trailing slash under the key it was saved with", async () => {
  const { value, stored } = await run(
    '{"gateways": {"ws://lab:7420/": {"name": "Old"}}}',
    Effect.gen(function* () {
      const cc = yield* CcSettingsState;
      yield* cc.setGatewayName("ws://lab:7420", "Lab");
      return yield* SubscriptionRef.get(cc.ref);
    }),
  );
  expect(value.gateways).toEqual([{ url: "ws://lab:7420/", name: "Lab" }]);
  expect(JSON.parse(stored ?? "")).toEqual({ gateways: { "ws://lab:7420/": { name: "Lab" } } });
});

it("warns of gateways that aren't an object, and won't name one there", async () => {
  const { value } = await run(
    '{"gateways": ["ws://lab:7420"]}',
    Effect.gen(function* () {
      const cc = yield* CcSettingsState;
      const { warnings } = yield* SubscriptionRef.get(cc.ref);
      return { warnings, error: yield* Effect.flip(cc.setGatewayName("ws://lab:7420", "Lab")) };
    }),
  );
  expect(value.warnings).toEqual([
    {
      path: ["gateways"],
      kind: "invalidValue",
      message: "gateways must be an object of gateway URLs",
    },
  ]);
  expect(value.error._tag).toBe("CcSettingsRefused");
});

it("locks a file that can't be read", async () => {
  const { value } = await run(
    { read: new CcSettingsFileError({ message: "denied" }) },
    Effect.gen(function* () {
      const cc = yield* CcSettingsState;
      const error = yield* Effect.flip(cc.setAccent("#7c8cff"));
      return { error, settings: yield* SubscriptionRef.get(cc.ref) };
    }),
  );
  expect(value.settings.file).toEqual({
    status: { unreadable: { message: "denied" } },
    document: null,
  });
  expect(value.error._tag).toBe("CcSettingsLocked");
});

it("fails a save the file refuses, and keeps what was there", async () => {
  const { value } = await run(
    { text: '{"accent": "#ff8a4c"}', write: new CcSettingsFileError({ message: "full" }) },
    Effect.gen(function* () {
      const cc = yield* CcSettingsState;
      const error = yield* Effect.flip(cc.setAccent("#7c8cff"));
      return { error, settings: yield* SubscriptionRef.get(cc.ref) };
    }),
  );
  expect(value.error).toEqual(new CcSettingsFileError({ message: "full" }));
  expect(value.settings.accent).toBe("#ff8a4c");
});

const current = CcSettingsState.use((cc) => SubscriptionRef.get(cc.ref));

type MemoryFile = {
  text?: string | null;
  // Each read or write fails with these instead.
  read?: CcSettingsFileError;
  write?: CcSettingsFileError;
};

// Runs `effect` on a file that holds `text`; `stored` is what the file holds after.
async function run<A, E>(
  file: string | null | MemoryFile,
  effect: Effect.Effect<A, E, CcSettingsState>,
) {
  const { text = null, ...fails }: MemoryFile =
    typeof file === "object" && file !== null ? file : { text: file };
  const stored = Ref.makeUnsafe(text);
  const layer = Layer.succeed(
    CcSettingsFile,
    jsonSettingsFile({
      path: "/memory",
      read: fails.read ? Effect.fail(fails.read) : Ref.get(stored),
      write: (text) => (fails.write ? Effect.fail(fails.write) : Ref.set(stored, text)),
    }),
  );
  const value = await Effect.runPromise(
    effect.pipe(Effect.provide(DefaultCcSettingsState.pipe(Layer.provide(layer)))),
  );
  return { value, stored: Ref.getUnsafe(stored) };
}
