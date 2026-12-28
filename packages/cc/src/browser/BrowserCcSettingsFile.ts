import { Effect, Layer } from "effect";
import { CcSettingsFile, CcSettingsFileError } from "../backend";
import { jsonSettingsFile } from "../backend/state/jsonSettingsFile";

const KEY = "bitplane-cc/settings";

// cc's settings as JSON under one `localStorage` key.
export const BrowserCcSettingsFile = Layer.succeed(
  CcSettingsFile,
  jsonSettingsFile({
    path: "/localStorage",
    read: Effect.try({ try: () => localStorage.getItem(KEY), catch: storageError }),
    write: (text) =>
      Effect.try({ try: () => localStorage.setItem(KEY, text), catch: storageError }),
  }),
);

function storageError(error: unknown) {
  return new CcSettingsFileError({
    message: error instanceof Error ? error.message : String(error),
  });
}
