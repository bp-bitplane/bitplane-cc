import {
  Context,
  Effect,
  Layer,
  Option,
  Schema,
  SchemaTransformation,
  SubscriptionRef,
} from "effect";
import { KeyValueStore } from "effect/persistence";
import { type FileTabs, fileTabKey } from "./fileTabs";

const FileTabSchema = Schema.Struct({
  path: Schema.String,
  mode: Schema.Literals(["index", "worktree", "file"]),
  pinned: Schema.Boolean,
});

const PlaneFileTabsSchema = Schema.Struct({
  tabs: Schema.Array(FileTabSchema),
  active: Schema.NullOr(Schema.String),
});

// Each plane's file tabs; a tab or plane that doesn't decode is dropped on its own.
const SavedFileTabs = Schema.Unknown.pipe(
  Schema.decodeTo(
    Schema.Record(Schema.String, Schema.Record(Schema.String, PlaneFileTabsSchema)),
    SchemaTransformation.transform<FileTabs, unknown>({
      decode: savedFileTabs,
      encode: (tabs) => tabs,
    }),
  ),
);

// What of the UI survives a reload. A plane's tabs are its sessions, and
// Recent ranks them by `lastActiveAt`, so neither is stored.
export const UiStateData = Schema.Struct({
  selected: Schema.NullOr(Schema.Struct({ hostId: Schema.String, planeId: Schema.String })),
  // Host id → plane id → the session whose tab was last active there.
  activeTab: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.String)),
  // The one host the Sidebar shows; null shows every host.
  hostFilter: Schema.NullOr(Schema.String),
  sidebarView: Schema.Literals(["planes", "recent"]),
  // Keys a state saved before the tool panel lacks; they decode to the defaults.
  toolPanelOpen: withDefault(Schema.Boolean, false),
  activeTool: withDefault(Schema.Literals(["sourceControl", "files"]), "sourceControl"),
  toolPanelWidth: withDefault(Schema.Number, 320),
  fileTabs: withDefault(SavedFileTabs, {}),
  diffStyle: withDefault(Schema.Literals(["unified", "split"]), "unified"),
});
export type UiStateData = typeof UiStateData.Type;

export type SelectedPlane = NonNullable<UiStateData["selected"]>;

export type Tool = UiStateData["activeTool"];

export type DiffStyle = UiStateData["diffStyle"];

export const MIN_TOOL_PANEL_WIDTH = 220;
export const MAX_TOOL_PANEL_WIDTH = 640;

export const DEFAULT_UI_STATE: UiStateData = {
  selected: null,
  activeTab: {},
  hostFilter: null,
  sidebarView: "planes",
  toolPanelOpen: false,
  activeTool: "sourceControl",
  toolPanelWidth: 320,
  fileTabs: {},
  diffStyle: "unified",
};

export class UiState extends Context.Service<
  UiState,
  {
    readonly ref: SubscriptionRef.SubscriptionRef<UiStateData>;
    readonly select: (plane: SelectedPlane | null) => Effect.Effect<void>;
    // `session` null forgets the plane's active tab.
    readonly setActiveTab: (plane: SelectedPlane, session: string | null) => Effect.Effect<void>;
    readonly setHostFilter: (hostId: string | null) => Effect.Effect<void>;
    readonly setSidebarView: (view: UiStateData["sidebarView"]) => Effect.Effect<void>;
    readonly setToolPanel: (panel: { open: boolean; tool: Tool }) => Effect.Effect<void>;
    readonly setToolPanelWidth: (width: number) => Effect.Effect<void>;
    readonly updateFileTabs: (f: (tabs: FileTabs) => FileTabs) => Effect.Effect<void>;
    readonly setDiffStyle: (style: DiffStyle) => Effect.Effect<void>;
  }
>()("bitplane/UiState") {}

const KEY = "bitplane-cc/ui";

export const DefaultUiState = Layer.effect(
  UiState,
  Effect.gen(function* () {
    const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, UiStateData);

    const saved = yield* store.get(KEY).pipe(Effect.catch(dropSaved));
    const ref = yield* SubscriptionRef.make(Option.getOrElse(saved, () => DEFAULT_UI_STATE));

    const update = (f: (data: UiStateData) => UiStateData) =>
      SubscriptionRef.updateAndGet(ref, f).pipe(
        Effect.flatMap((data) => store.set(KEY, data)),
        Effect.catch((error) => Effect.logWarning("Couldn't save the UI state", error)),
      );

    return {
      ref,
      select: (selected) => update((data) => ({ ...data, selected })),
      setActiveTab: ({ hostId, planeId }, session) =>
        update((data) => {
          const { [planeId]: _, ...others } = data.activeTab[hostId] ?? {};
          const planes = session === null ? others : { ...others, [planeId]: session };
          return { ...data, activeTab: { ...data.activeTab, [hostId]: planes } };
        }),
      setHostFilter: (hostFilter) => update((data) => ({ ...data, hostFilter })),
      setSidebarView: (sidebarView) => update((data) => ({ ...data, sidebarView })),
      setToolPanel: ({ open, tool }) =>
        update((data) => ({ ...data, toolPanelOpen: open, activeTool: tool })),
      setToolPanelWidth: (width) =>
        update((data) => ({
          ...data,
          toolPanelWidth: Math.round(
            Math.min(MAX_TOOL_PANEL_WIDTH, Math.max(MIN_TOOL_PANEL_WIDTH, width)),
          ),
        })),
      updateFileTabs: (f) => update((data) => ({ ...data, fileTabs: f(data.fileTabs) })),
      setDiffStyle: (diffStyle) => update((data) => ({ ...data, diffStyle })),
    };
  }),
);

// The UI state in the browser's `localStorage`.
export const BrowserUiState = DefaultUiState.pipe(
  Layer.provide(KeyValueStore.layerStorage(() => localStorage)),
);

// A value that doesn't decode, from an older cc or another hand, is dropped whole.
const dropSaved = (error: unknown) =>
  Effect.as(Effect.logWarning("Dropped the saved UI state", error), Option.none<UiStateData>());

function withDefault<S extends Schema.Constraint>(schema: S, value: S["Encoded"]) {
  return Schema.withDecodingDefaultKey<S>(Effect.succeed(value))(schema);
}

function savedFileTabs(saved: unknown): FileTabs {
  const hosts: Record<string, Record<string, Schema.Schema.Type<typeof PlaneFileTabsSchema>>> = {};
  for (const [hostId, planes] of entries(saved)) {
    for (const [planeId, plane] of entries(planes)) {
      if (!isSavedPlane(plane)) continue;
      const tabs = plane.tabs.filter(isFileTab);
      if (tabs.length === 0) continue;
      const active = tabs.map(fileTabKey).find((key) => key === plane.active) ?? null;
      hosts[hostId] = { ...hosts[hostId], [planeId]: { tabs, active } };
    }
  }
  return hosts;
}

// A saved plane's shape before its tabs are each decoded.
const isSavedPlane = Schema.is(
  Schema.Struct({ tabs: Schema.Array(Schema.Unknown), active: Schema.optionalKey(Schema.Unknown) }),
);

const isFileTab = Schema.is(FileTabSchema);

const isSavedRecord = Schema.is(Schema.Record(Schema.String, Schema.Unknown));

const entries = (value: unknown) => (isSavedRecord(value) ? Object.entries(value) : []);
