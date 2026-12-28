import type { FileStatus } from "@bitplane/protocol/schema";
import { Effect } from "effect";
import { loadsNothing } from "../settings/fileStatus";
import { isJsonObject, type JsonObject } from "../utils/json";
import type { CcSettingsDocument, CcSettingsEdit, CcSettingsFile } from "./CcSettingsFile";
import { CcSettingsFileError } from "./CcSettingsFile";

// cc's settings as JSON text; `read` gives null while there is none.
export function jsonSettingsFile({
  path,
  read,
  write,
}: {
  path: string;
  read: Effect.Effect<string | null, CcSettingsFileError>;
  write: (text: string) => Effect.Effect<void, CcSettingsFileError>;
}): CcSettingsFile["Service"] {
  return {
    path,
    format: "JSON",
    read: read.pipe(
      Effect.map(parse),
      Effect.catch(({ message }) =>
        Effect.succeed({ status: { unreadable: { message } }, document: null }),
      ),
    ),
    edit: (edit) =>
      Effect.gen(function* () {
        const { status, document } = parse(yield* read);
        if (loadsNothing(status)) {
          return yield* new CcSettingsFileError({ message: `${path} is not valid JSON` });
        }
        const edited = applyEdit(isJsonObject(document) ? document : {}, edit);
        yield* write(JSON.stringify(edited, null, 2));
      }),
  };
}

function applyEdit(document: JsonObject, { path, value }: CcSettingsEdit): JsonObject {
  const [key, ...rest] = path;
  if (key === undefined) return document;
  if (rest.length > 0) {
    const inner = document[key];
    if (inner === undefined && value === null) return document;
    return {
      ...document,
      [key]: applyEdit(isJsonObject(inner) ? inner : {}, { path: rest, value }),
    };
  }
  if (value !== null) return { ...document, [key]: value };
  const { [key]: _, ...others } = document;
  return others;
}

function parse(text: string | null): CcSettingsDocument {
  if (text === null) return { status: "missing", document: null };
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Only some engines say where, e.g. V8's "… (line 1 column 7)".
    const at = /line (\d+) column (\d+)/.exec(message);
    return invalid({ message, line: Number(at?.[1] ?? 0), col: Number(at?.[2] ?? 0) });
  }
  return isJsonObject(document)
    ? { status: "ok", document }
    : invalid({ message: "the settings must be a JSON object", line: 1, col: 1 });
}

const invalid = (
  why: Extract<FileStatus, { invalid: unknown }>["invalid"],
): CcSettingsDocument => ({ status: { invalid: why }, document: null });
