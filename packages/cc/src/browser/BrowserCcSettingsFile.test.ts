import { DEFAULT_ACCENT } from "@bitplane/ui/accent";
import { Effect, Layer, SubscriptionRef } from "effect";
import { CcSettingsFileError } from "../backend/state/CcSettingsFile";
import { CcSettingsState, DefaultCcSettingsState } from "../backend/state/CcSettingsState";
import { BrowserCcSettingsFile } from "./BrowserCcSettingsFile";

const KEY = "bitplane-cc/settings";

// Node's own `localStorage` hides jsdom's, and is undefined without `--localstorage-file`.
beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("reads nothing saved as the defaults, from /localStorage", async () => {
  const settings = await run(current);

  expect(settings).toMatchObject({
    path: "/localStorage",
    file: { status: "missing", document: null },
    accent: DEFAULT_ACCENT,
  });
});

it("keeps a saved accent for the next start, with the keys cc doesn't know", async () => {
  localStorage.setItem(KEY, JSON.stringify({ editor: { tabs: 2 } }));

  await run(CcSettingsState.use((cc) => cc.setAccent("#7c8cff")));

  expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toEqual({
    editor: { tabs: 2 },
    accent: "#7c8cff",
  });
  expect((await run(current)).accent).toBe("#7c8cff");
});

it("locks what it can't read from storage", async () => {
  vi.spyOn(localStorage, "getItem").mockImplementation(() => {
    throw new Error("access denied");
  });

  const settings = await run(current);

  expect(settings.file).toEqual({
    status: { unreadable: { message: "access denied" } },
    document: null,
  });
});

it("fails a save storage refuses", async () => {
  vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new DOMException("quota exceeded", "QuotaExceededError");
  });

  const error = await run(Effect.flip(CcSettingsState.use((cc) => cc.setAccent("#7c8cff"))));

  expect(error).toEqual(new CcSettingsFileError({ message: "quota exceeded" }));
});

const current = CcSettingsState.use((cc) => SubscriptionRef.get(cc.ref));

function run<A, E>(effect: Effect.Effect<A, E, CcSettingsState>) {
  return Effect.runPromise(
    effect.pipe(Effect.provide(Layer.provide(DefaultCcSettingsState, BrowserCcSettingsFile))),
  );
}

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
  };
}
