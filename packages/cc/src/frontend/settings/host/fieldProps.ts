import type { Settings } from "@bitplane/protocol/schema";
import { type Edits, type Path, tomlText } from "../../../backend/settings/draft";
import type { HostSettingsPage } from "../../../backend/state/hostSettings";

export interface FormProps {
  doc: unknown;
  edits: Edits;
  settings: Settings;
  locked: boolean;
  invalid: HostSettingsPage["invalid"];
  update: (edits: Edits) => void;
}

export const isInvalid = (form: FormProps, path: Path) =>
  form.invalid !== undefined && form.invalid.path.join("\0") === path.join("\0");

// Why the last save refused the op at one of `paths`, if it did.
export const refusal = (form: FormProps, ...paths: Path[]) =>
  paths.some((path) => isInvalid(form, path)) ? form.invalid?.message : undefined;

export const effectTone = ({ warn, pending }: { warn: boolean; pending: boolean }) =>
  warn ? "warning" : pending ? "pending" : undefined;

export function warningsAt(settings: Settings, path: Path): string[] {
  const key = JSON.stringify(path);
  return settings.next.warnings
    .filter((w) => JSON.stringify(w.path.slice(0, path.length)) === key)
    .map((w) => w.message);
}

export function show(value: unknown): string {
  if (value === undefined) return "not set by settings";
  if (value === null) return "unset";
  if (value === "") return '""';
  return typeof value === "string" ? value : tomlText(value);
}
