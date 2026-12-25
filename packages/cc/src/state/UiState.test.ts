// @vitest-environment node
import { Effect, SubscriptionRef } from "effect";
import { KeyValueStore } from "effect/persistence";
import { DEFAULT_UI_STATE, DefaultUiState, UiState } from "./UiState";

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
  });
  expect(JSON.parse(stored ?? "")).toEqual(restored);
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
