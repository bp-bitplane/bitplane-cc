import type { FileStatus } from "@bitplane/protocol/schema";

export type SettingsFormat = "JSON" | "TOML";

type Unloadable = Exclude<FileStatus, string>;

// Invalid, unreadable or a newer `version`: the file loads nothing and isn't written.
export function loadsNothing(status: FileStatus): status is Unloadable {
  return typeof status === "object";
}

// Why a file loads nothing, in the words the notices use. A JSON parser may not say
// where it failed (line 0).
export function fileError(
  status: FileStatus,
  path: string,
  writer: "daemon" | "cc",
  format: SettingsFormat,
): string | null {
  if (!loadsNothing(status)) return null;
  if ("invalid" in status) {
    const { line, col, message } = status.invalid;
    const at = line > 0 ? ` (line ${line}, column ${col})` : "";
    return `${path} is not valid ${format}${at}: ${message}`;
  }
  if ("unreadable" in status) return `can't read ${path}: ${status.unreadable.message}`;
  return `written by a newer ${writer} (version ${status.newerVersion.version}); edit by hand or upgrade`;
}
