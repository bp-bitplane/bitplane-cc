import { FileStatus, type SettingsFile, type SettingsWarning } from "@bitplane/protocol/schema";
import { DEFAULT_ACCENT, isAccent } from "@bitplane/ui/accent";
import { Context, Effect, Layer, Schema, SubscriptionRef } from "effect";
import { sameGateway } from "../utils/gatewayUrl";
import { isJsonObject, type JsonObject } from "../utils/json";
import { BrowserCcSettingsFile, CcSettingsFile, type CcSettingsFileError } from "./CcSettingsFile";

export type GatewaySetting = { url: string; name: string | null };

export type CcSettingsStateData = {
  path: string;
  file: SettingsFile;
  // `#rrggbb`, the default when the document doesn't give a valid one.
  accent: string;
  defaultAccent: string;
  // `gateways."<url>".name`, in document order.
  gateways: readonly GatewaySetting[];
  warnings: readonly SettingsWarning[];
};

// The file loads nothing, so cc doesn't write it.
export class CcSettingsLocked extends Schema.TaggedError<CcSettingsLocked>()("CcSettingsLocked", {
  status: FileStatus,
}) {}

// A change cc doesn't make, e.g. an accent that isn't a colour.
export class CcSettingsRefused extends Schema.TaggedError<CcSettingsRefused>()(
  "CcSettingsRefused",
  { message: Schema.String },
) {}

export type CcSettingsError = CcSettingsLocked | CcSettingsRefused | CcSettingsFileError;

export class CcSettingsState extends Context.Service<
  CcSettingsState,
  {
    readonly ref: SubscriptionRef.SubscriptionRef<CcSettingsStateData>;
    readonly setAccent: (accent: string) => Effect.Effect<void, CcSettingsError>;
    // `null` removes the name and keeps the gateway's entry.
    readonly setGatewayName: (
      url: string,
      name: string | null,
    ) => Effect.Effect<void, CcSettingsError>;
  }
>()("bitplane/CcSettingsState") {}

export const readCcSettings = CcSettingsFile.use(read);

export const DefaultCcSettingsState = Layer.effect(
  CcSettingsState,
  Effect.gen(function* () {
    const file = yield* CcSettingsFile;
    const ref = yield* SubscriptionRef.make(yield* read(file));

    // Applies `change` to the document as the file holds it now, and writes it.
    const edit = (change: (document: JsonObject) => JsonObject | CcSettingsRefused) =>
      Effect.gen(function* () {
        const settings = yield* read(file);
        yield* SubscriptionRef.set(ref, settings);
        const { status, document } = settings.file;
        if (status !== "ok" && status !== "missing") {
          return yield* new CcSettingsLocked({ status });
        }
        const changed = change(isJsonObject(document) ? document : {});
        if (changed instanceof CcSettingsRefused) return yield* changed;
        const next = JSON.stringify(changed, null, 2);
        yield* file.write(next);
        yield* SubscriptionRef.set(ref, parse(file.path, next));
      });

    return {
      ref,
      setAccent: (accent) =>
        isAccent(accent)
          ? edit((document) => ({ ...document, accent: accent.toLowerCase() }))
          : new CcSettingsRefused({ message: `${accent} isn't ${A_COLOUR}` }),
      setGatewayName: (url, name) =>
        edit((document) => {
          const gateways = document.gateways ?? {};
          if (!isJsonObject(gateways))
            return new CcSettingsRefused({ message: GATEWAYS_NOT_OBJECT });
          const key = Object.keys(gateways).find((saved) => sameGateway(saved, url)) ?? url;
          const entry = gateways[key] ?? {};
          if (!isJsonObject(entry)) {
            return new CcSettingsRefused({ message: `gateways."${key}" must be an object` });
          }
          const { name: _, ...rest } = entry;
          const trimmed = name?.trim();
          const named = trimmed ? { ...rest, name: trimmed } : rest;
          return { ...document, gateways: { ...gateways, [key]: named } };
        }),
    };
  }),
);

export const BrowserCcSettingsState = DefaultCcSettingsState.pipe(
  Layer.provide(BrowserCcSettingsFile),
);

const A_COLOUR = `a colour like "${DEFAULT_ACCENT}"`;
const GATEWAYS_NOT_OBJECT = "gateways must be an object of gateway URLs";

// A file that can't be read is `unreadable`, and locked like an invalid one.
function read(file: CcSettingsFile["Service"]): Effect.Effect<CcSettingsStateData> {
  return file.read.pipe(
    Effect.map((text) => parse(file.path, text)),
    Effect.catch(({ message }) =>
      Effect.succeed({
        ...parse(file.path, null),
        file: { status: { unreadable: { message } }, document: null },
      }),
    ),
  );
}

function parse(path: string, text: string | null): CcSettingsStateData {
  const settings: CcSettingsStateData = {
    path,
    file: { status: "missing", document: null },
    accent: DEFAULT_ACCENT,
    defaultAccent: DEFAULT_ACCENT,
    gateways: [],
    warnings: [],
  };
  if (text === null) return settings;
  const document = parseJson(text);
  if ("invalid" in document) return { ...settings, file: { status: document, document: null } };
  const { accent, gateways } = document.ok;
  const found = {
    accent: accent === undefined ? null : readAccent(accent),
    gateways: gateways === undefined ? null : readGateways(gateways),
  };
  return {
    ...settings,
    file: { status: "ok", document: document.ok },
    accent: found.accent?.accent ?? DEFAULT_ACCENT,
    gateways: found.gateways?.gateways ?? [],
    warnings: [found.accent?.warning, found.gateways?.warning].filter((w) => w !== undefined),
  };
}

function readGateways(gateways: unknown): {
  gateways: GatewaySetting[];
  warning?: SettingsWarning;
} {
  if (!isJsonObject(gateways)) {
    return {
      gateways: [],
      warning: { path: ["gateways"], kind: "invalidValue", message: GATEWAYS_NOT_OBJECT },
    };
  }
  return {
    gateways: Object.entries(gateways).map(([url, entry]) => {
      const name = isJsonObject(entry) && typeof entry.name === "string" ? entry.name.trim() : "";
      return { url, name: name || null };
    }),
  };
}

function readAccent(accent: unknown): { accent: string; warning?: SettingsWarning } {
  if (typeof accent === "string" && isAccent(accent)) return { accent: accent.toLowerCase() };
  const message = `accent must be ${A_COLOUR}; using the default`;
  return { accent: DEFAULT_ACCENT, warning: { path: ["accent"], kind: "invalidValue", message } };
}

function parseJson(
  text: string,
): { ok: JsonObject } | Extract<typeof FileStatus.Type, { invalid: unknown }> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Only some engines say where, e.g. V8's "… (line 1 column 7)".
    const at = /line (\d+) column (\d+)/.exec(message);
    return { invalid: { message, line: Number(at?.[1] ?? 0), col: Number(at?.[2] ?? 0) } };
  }
  if (!isJsonObject(value)) {
    return { invalid: { message: "the settings must be a JSON object", line: 1, col: 1 } };
  }
  return { ok: value };
}
