import type { Settings, SettingsSetParams } from "@bitplane/protocol/schema";
import { Effect, SubscriptionRef } from "effect";
import { SettingsChanged, SettingsInvalid } from "../clients/rpcMethods";
import { loadsNothing } from "../settings/fileStatus";
import { type Edits, type Path, rebase, toOps } from "../settings/host/draft";

// A host's Settings page: the file as last read, and the draft over it.
export type HostSettingsPage = {
  settings: Settings | undefined;
  loadError: string | undefined;
  edits: Edits;
  // The file changed under the draft, which was rebased on it.
  conflict: boolean;
  saving: boolean;
  saveError: string | undefined;
  // The field whose op the daemon refused, and why.
  invalid: { path: Path; message: string } | undefined;
};

export type SettingsCalls = {
  get: Effect.Effect<Settings, Failure>;
  set: (
    params: SettingsSetParams,
  ) => Effect.Effect<Settings, Failure | SettingsChanged | SettingsInvalid>;
};

export const EMPTY_PAGE: HostSettingsPage = {
  settings: undefined,
  loadError: undefined,
  edits: {},
  conflict: false,
  saving: false,
  saveError: undefined,
  invalid: undefined,
};

// A file that loads nothing is edited by hand only.
export const isLocked = (page: HostSettingsPage) =>
  page.settings !== undefined && loadsNothing(page.settings.file.status);

export const makeHostSettings = (calls: SettingsCalls) =>
  Effect.gen(function* () {
    const ref = yield* SubscriptionRef.make(EMPTY_PAGE);
    const update = (f: (page: HostSettingsPage) => Partial<HostSettingsPage>) =>
      SubscriptionRef.update(ref, (page) => ({ ...page, ...f(page) }));

    // Reads the file again; the draft is kept on the keys that didn't change.
    const load = calls.get.pipe(
      Effect.flatMap((settings) =>
        update((page) => {
          if (!page.settings) return { settings, loadError: undefined };
          const edits = rebase(page.settings.file.document, settings.file.document, page.edits);
          const dropped = Object.keys(page.edits).some((key) => !(key in edits));
          return { settings, loadError: undefined, edits, conflict: page.conflict || dropped };
        }),
      ),
      Effect.catch((error) => update(() => ({ loadError: describe(error) }))),
    );

    const setEdits = (edits: Edits) =>
      update(() => ({ edits, saveError: undefined, invalid: undefined }));

    const discard = update(() => ({
      edits: {},
      conflict: false,
      saveError: undefined,
      invalid: undefined,
    }));

    // One `settings.set` with every edit, against the revision last read.
    const save = Effect.gen(function* () {
      const page = yield* SubscriptionRef.get(ref);
      const { settings } = page;
      const ops = toOps(page.edits);
      if (!settings || page.saving || isLocked(page) || ops.length === 0) return;
      yield* update(() => ({ saving: true, saveError: undefined, invalid: undefined }));
      yield* calls.set({ revision: settings.revision, ops }).pipe(
        Effect.flatMap((saved) =>
          update(() => ({ settings: saved, edits: {}, conflict: false, saving: false })),
        ),
        Effect.catch((error) => {
          if (error instanceof SettingsChanged) {
            return Effect.andThen(
              load,
              update(() => ({ conflict: true, saving: false })),
            );
          }
          if (!(error instanceof SettingsInvalid)) {
            return update(() => ({ saving: false, saveError: describe(error) }));
          }
          const op = opIndex(error.detail);
          const path = op === undefined ? undefined : ops[op]?.path;
          if (path) {
            return update(() => ({ saving: false, invalid: { path, message: error.message } }));
          }
          // No op at fault: the file itself became unloadable, which a read shows.
          return Effect.andThen(
            load,
            update(() => ({ saving: false, saveError: error.message })),
          );
        }),
      );
    });

    return { ref, load, setEdits, discard, save };
  });

type Failure = { readonly _tag: string; readonly message?: string };

function opIndex(detail: unknown): number | undefined {
  if (typeof detail !== "object" || detail === null || !("op" in detail)) return undefined;
  return typeof detail.op === "number" ? detail.op : undefined;
}

function describe(error: Failure): string {
  if (error._tag === "NotConnected") return "the daemon isn't connected";
  if (error._tag === "ConnectionLost") return "the connection closed";
  return error.message || error._tag;
}
