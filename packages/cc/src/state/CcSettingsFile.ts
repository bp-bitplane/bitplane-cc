import { Context, Effect, Layer, Schema } from "effect";

export class CcSettingsFileError extends Schema.TaggedError<CcSettingsFileError>()(
  "CcSettingsFileError",
  { message: Schema.String },
) {}

// Where cc keeps its own settings document, a platform hook; `read` gives null while there is none.
export class CcSettingsFile extends Context.Service<
  CcSettingsFile,
  {
    // Where the document is, as the settings notices name it.
    readonly path: string;
    readonly read: Effect.Effect<string | null, CcSettingsFileError>;
    readonly write: (text: string) => Effect.Effect<void, CcSettingsFileError>;
  }
>()("bitplane/CcSettingsFile") {}

const KEY = "bitplane-cc/settings";

// The document as JSON under one `localStorage` key.
export const BrowserCcSettingsFile = Layer.succeed(CcSettingsFile, {
  path: "/localStorage",
  read: Effect.try({
    try: () => localStorage.getItem(KEY),
    catch: storageError,
  }),
  write: (text) =>
    Effect.try({
      try: () => localStorage.setItem(KEY, text),
      catch: storageError,
    }),
});

function storageError(error: unknown) {
  return new CcSettingsFileError({
    message: error instanceof Error ? error.message : String(error),
  });
}
