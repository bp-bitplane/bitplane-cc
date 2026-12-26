// @vitest-environment node
import { Effect, SubscriptionRef } from "effect";
import { KeyValueStore } from "effect/persistence";
import { openFileTab } from "./fileTabs";
import {
  DEFAULT_UI_STATE,
  DefaultUiState,
  MAX_TOOL_PANEL_WIDTH,
  MIN_TOOL_PANEL_WIDTH,
  UiState,
} from "./UiState";

const KEY = "bitplane-cc/ui";

it("starts from the defaults", async () => {
  expect(await inMemory(current)).toEqual(DEFAULT_UI_STATE);
});

it("saves each change and restores it", async () => {
  const { restored, stored } = await inMemory(
    Effect.gen(function* () {
      yield* Effect.provide(
        UiState.use((ui) =>
          Effect.all([
            ui.select({ hostId: "box", planeId: "feat" }),
            ui.setActiveTab({ hostId: "box", planeId: "feat" }, "s2"),
            ui.setActiveTab({ hostId: "box", planeId: "old" }, "s1"),
            ui.setActiveTab({ hostId: "box", planeId: "old" }, null),
            ui.setHostFilter("box"),
            ui.setSidebarView("recent"),
            ui.setToolPanel({ open: true, tool: "files" }),
            ui.setToolPanelWidth(400),
            ui.updateFileTabs((tabs) =>
              openFileTab(tabs, { hostId: "box", planeId: "feat" }, { path: "a.md", mode: "file" }),
            ),
            ui.setDiffStyle("split"),
          ]),
        ),
        DefaultUiState,
      );
      const stored = yield* KeyValueStore.KeyValueStore.use((store) => store.get(KEY));
      return { restored: yield* current, stored };
    }),
  );

  expect(restored).toEqual({
    selected: { hostId: "box", planeId: "feat" },
    activeTab: { box: { feat: "s2" } },
    hostFilter: "box",
    sidebarView: "recent",
    toolPanelOpen: true,
    activeTool: "files",
    toolPanelWidth: 400,
    fileTabs: {
      box: { feat: { tabs: [{ path: "a.md", mode: "file", pinned: false }], active: "file:a.md" } },
    },
    diffStyle: "split",
  });
  expect(JSON.parse(stored ?? "")).toEqual(restored);
});

it("keeps a saved state from before the tool panel, with the panel's defaults", async () => {
  const saved = { selected: null, activeTab: {}, hostFilter: "box", sidebarView: "planes" };
  const data = await inMemory(
    Effect.andThen(
      KeyValueStore.KeyValueStore.use((store) => store.set(KEY, JSON.stringify(saved))),
      current,
    ),
  );

  expect(data).toEqual({ ...DEFAULT_UI_STATE, hostFilter: "box" });
});

it("drops a malformed file tab and keeps the rest", async () => {
  const good = { path: "a.md", mode: "file", pinned: true };
  const saved = {
    ...DEFAULT_UI_STATE,
    fileTabs: {
      box: {
        feat: { tabs: [good, { path: "b.md", mode: "blame" }, 7], active: "file:a.md" },
        bad: "not tabs",
      },
    },
  };
  const data = await inMemory(
    Effect.andThen(
      KeyValueStore.KeyValueStore.use((store) => store.set(KEY, JSON.stringify(saved))),
      current,
    ),
  );

  expect(data.fileTabs).toEqual({ box: { feat: { tabs: [good], active: "file:a.md" } } });
});

it("clamps the tool panel's width", async () => {
  const widths = await inMemory(
    Effect.provide(
      UiState.use((ui) =>
        Effect.gen(function* () {
          yield* ui.setToolPanelWidth(10);
          const narrow = (yield* SubscriptionRef.get(ui.ref)).toolPanelWidth;
          yield* ui.setToolPanelWidth(5000);
          return [narrow, (yield* SubscriptionRef.get(ui.ref)).toolPanelWidth];
        }),
      ),
      DefaultUiState,
    ),
  );

  expect(widths).toEqual([MIN_TOOL_PANEL_WIDTH, MAX_TOOL_PANEL_WIDTH]);
});

it.each([
  ["not JSON", "{"],
  ["an older shape", JSON.stringify({ selectedPlaneId: "feat", sidebar: { view: "recent" } })],
  ["a bad field", JSON.stringify({ ...DEFAULT_UI_STATE, sidebarView: "hosts" })],
])("falls back to the defaults from %s", async (_, saved) => {
  const data = await inMemory(
    Effect.andThen(
      KeyValueStore.KeyValueStore.use((store) => store.set(KEY, saved)),
      current,
    ),
  );

  expect(data).toEqual(DEFAULT_UI_STATE);
});

// The state a fresh UiState loads from the store.
const current = Effect.provide(
  UiState.use((ui) => SubscriptionRef.get(ui.ref)),
  DefaultUiState,
);

const inMemory = <A, E>(effect: Effect.Effect<A, E, KeyValueStore.KeyValueStore>) =>
  Effect.runPromise(Effect.provide(effect, KeyValueStore.layerMemory));
