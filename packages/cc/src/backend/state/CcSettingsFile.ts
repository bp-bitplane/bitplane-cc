import type { SettingsFile } from "@bitplane/protocol/schema";
import { Context, type Effect, Schema } from "effect";
import type { SettingsFormat } from "../settings/fileStatus";

export class CcSettingsFileError extends Schema.TaggedError<CcSettingsFileError>()(
  "CcSettingsFileError",
  { message: Schema.String },
) {}

export type CcSettingsDocument = SettingsFile;

// Sets the string at `path`, or with null removes it and keeps the tables around it.
export interface CcSettingsEdit {
  readonly path: readonly string[];
  readonly value: string | null;
}

// Where cc keeps its own settings, a platform hook.
export class CcSettingsFile extends Context.Service<
  CcSettingsFile,
  {
    // Where the file is, as the settings notices name it.
    readonly path: string;
    readonly format: SettingsFormat;
    // A file that can't be read is `unreadable`, not a failure.
    readonly read: Effect.Effect<CcSettingsDocument>;
    // Applies `edit` to the file as it is now, creating a missing one; everything else in it stays.
    readonly edit: (edit: CcSettingsEdit) => Effect.Effect<void, CcSettingsFileError>;
  }
>()("bitplane/CcSettingsFile") {}
