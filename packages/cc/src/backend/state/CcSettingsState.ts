import { FileStatus, type SettingsFile, type SettingsWarning } from "@bitplane/protocol/schema";
import { DEFAULT_ACCENT, isAccent } from "@bitplane/ui/accent";
import { Context, Effect, Layer, Schema, SubscriptionRef } from "effect";
import { loadsNothing, type SettingsFormat } from "../settings/fileStatus";
import { sameGateway } from "../utils/gatewayUrl";
import { isJsonObject, type JsonObject } from "../utils/json";
import { type CcSettingsEdit, CcSettingsFile, type CcSettingsFileError } from "./CcSettingsFile";

export type GatewaySetting = { url: string; name: string | null };

export type CcSettingsStateData = {
  path: string;
  format: SettingsFormat;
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

export const DefaultCcSettingsState = Layer.effect(
  CcSettingsState,
  Effect.gen(function* () {
    const file = yield* CcSettingsFile;
    const ref = yield* SubscriptionRef.make(yield* read(file));

    // Makes the edit `change` gives for the document as the file holds it now.
    const edit = (change: (document: JsonObject) => CcSettingsEdit | CcSettingsRefused) =>
      Effect.gen(function* () {
        const settings = yield* read(file);
        yield* SubscriptionRef.set(ref, settings);
        const { status, document } = settings.file;
        if (loadsNothing(status)) {
          return yield* new CcSettingsLocked({ status });
        }
        const changed = change(isJsonObject(document) ? document : {});
        if (changed instanceof CcSettingsRefused) return yield* changed;
        yield* file.edit(changed);
        yield* SubscriptionRef.set(ref, yield* read(file));
      });

    return {
      ref,
      setAccent: (accent) =>
        isAccent(accent)
          ? edit(() => ({ path: ["accent"], value: accent.toLowerCase() }))
          : new CcSettingsRefused({ message: `${accent} isn't ${A_COLOUR}` }),
      setGatewayName: (url, name) =>
        edit((document) => {
          const gateways = document.gateways ?? {};
          if (!isJsonObject(gateways))
            return new CcSettingsRefused({ message: GATEWAYS_NOT_OBJECT });
          const key = Object.keys(gateways).find((saved) => sameGateway(saved, url)) ?? url;
          if (!isJsonObject(gateways[key] ?? {})) {
            return new CcSettingsRefused({ message: `gateways."${key}" must be an object` });
          }
          return { path: ["gateways", key, "name"], value: name?.trim() || null };
        }),
    };
  }),
);

const A_COLOUR = `a colour like "${DEFAULT_ACCENT}"`;
const GATEWAYS_NOT_OBJECT = "gateways must be an object of gateway URLs";

const read = ({ path, format, read }: CcSettingsFile["Service"]) =>
  Effect.map(read, (file): CcSettingsStateData => {
    const { accent, gateways } = isJsonObject(file.document) ? file.document : {};
    const found = {
      accent: accent === undefined ? null : readAccent(accent),
      gateways: gateways === undefined ? null : readGateways(gateways),
    };
    return {
      path,
      format,
      file,
      accent: found.accent?.accent ?? DEFAULT_ACCENT,
      defaultAccent: DEFAULT_ACCENT,
      gateways: found.gateways?.gateways ?? [],
      warnings: [found.accent?.warning, found.gateways?.warning].filter((w) => w !== undefined),
    };
  });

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
