import type { FileStatus } from "../ipc";

/** Invalid TOML, unreadable or a newer `version`: the file loads nothing and isn't written. */
export function loadsNothing(status: FileStatus): status is Exclude<FileStatus, string> {
  return typeof status === "object";
}

/** Why a file loads nothing, in the words the notices use; `writer` is who reads it. */
export function fileError(
  status: FileStatus,
  path: string,
  writer: "daemon" | "cc",
): string | null {
  if (!loadsNothing(status)) return null;
  if (status.invalid) {
    const { line, col, message } = status.invalid;
    return `${path} is not valid TOML (line ${line}, column ${col}): ${message}`;
  }
  if (status.unreadable) return `can't read ${path}: ${status.unreadable.message}`;
  return `written by a newer ${writer} (version ${status.newerVersion?.version}); edit by hand or upgrade`;
}
