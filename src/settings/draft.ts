/**
 * A host page's draft: edits over `settings.get`'s `file.document`, keyed
 * by TOML path, turned into one `settings.set` on Save.
 */
import type { SettingsOp, SettingValue } from "../ipc";

export type Path = string[];
export type Edit = { kind: "set"; value: SettingValue } | { kind: "remove" };
/** JSON of the path → its edit, in the order made. */
export type Edits = Record<string, Edit>;

export const ENV: Path = ["env"];
export const AGENT_ENV: Path = ["agent", "claude", "env"];
export const COMMAND: Path = ["agent", "claude", "command"];
export const SHELL: Path = ["terminal", "shell"];
export const CAPTURE_ENABLED: Path = ["capture", "enabled"];
export const TIMEOUT_SECS: Path = ["capture", "timeout_secs"];

/** The value at `path` in the document, `undefined` when absent. */
export function valueAt(doc: unknown, path: Path): unknown {
  let at = doc;
  for (const part of path) {
    if (!isTable(at)) return undefined;
    at = at[part];
  }
  return at;
}

/** The value at `path` with the draft applied. */
export function draftValue(doc: unknown, edits: Edits, path: Path): unknown {
  const edit = edits[keyOf(path)];
  if (!edit) return valueAt(doc, path);
  return edit.kind === "set" ? edit.value : undefined;
}

export function isEdited(edits: Edits, path: Path): boolean {
  return keyOf(path) in edits;
}

/** Sets `path` to `value`, or removes it with `undefined`; an edit back to the file's value is dropped. */
export function withEdit(
  doc: unknown,
  edits: Edits,
  path: Path,
  value: SettingValue | undefined,
): Edits {
  const { [keyOf(path)]: _, ...rest } = edits;
  if (same(valueAt(doc, path), value)) return rest;
  return {
    ...rest,
    [keyOf(path)]: value === undefined ? { kind: "remove" } : { kind: "set", value },
  };
}

export function toOps(edits: Edits): SettingsOp[] {
  return Object.entries(edits).map(([key, edit]) => {
    const path = JSON.parse(key) as Path;
    return edit.kind === "set" ? { op: "set", path, value: edit.value } : { op: "remove", path };
  });
}

/**
 * The draft over a file that changed under it: edits to keys the change
 * touched are dropped, the rest kept.
 */
export function rebase(before: unknown, after: unknown, edits: Edits): Edits {
  let kept: Edits = {};
  for (const [key, edit] of Object.entries(edits)) {
    const path = JSON.parse(key) as Path;
    if (!same(valueAt(before, path), valueAt(after, path))) continue;
    kept = withEdit(after, kept, path, edit.kind === "set" ? edit.value : undefined);
  }
  return kept;
}

export interface EnvRow {
  name: string;
  /** The draft value: a string, `false` (unset) or some other TOML value. */
  value: unknown;
  edited: boolean;
}

/** An env table's rows with the draft applied: the file's order, then added ones. */
export function envRows(doc: unknown, edits: Edits, table: Path): EnvRow[] {
  const base = valueAt(doc, table);
  const names = isTable(base) ? Object.keys(base) : [];
  for (const key of Object.keys(edits)) {
    const path = JSON.parse(key) as Path;
    const name = path[table.length];
    if (path.length === table.length + 1 && same(path.slice(0, -1), table) && name) {
      if (!names.includes(name)) names.push(name);
    }
  }
  return names.flatMap((name) => {
    const path = [...table, name];
    const value = draftValue(doc, edits, path);
    return value === undefined ? [] : [{ name, value, edited: isEdited(edits, path) }];
  });
}

/** Renames a variable: the old key goes, the new one gets its value. */
export function renameEnv(
  doc: unknown,
  edits: Edits,
  table: Path,
  from: string,
  to: string,
): Edits {
  const value = draftValue(doc, edits, [...table, from]) as SettingValue;
  return withEdit(doc, withEdit(doc, edits, [...table, from], undefined), [...table, to], value);
}

/** The env tables as the backend's lookup takes them; `null` unsets. */
export function envMap(doc: unknown, edits: Edits, table: Path): Record<string, string | null> {
  const map: Record<string, string | null> = {};
  for (const row of envRows(doc, edits, table)) {
    if (typeof row.value === "string") map[row.name] = row.value;
    else if (row.value === false) map[row.name] = null;
  }
  return map;
}

/** Keys this cc has no form for, as dotted paths with TOML-ish values. */
export function unknownKeys(doc: unknown): { key: string; value: string }[] {
  const out: { key: string; value: string }[] = [];
  const walk = (value: unknown, path: Path) => {
    if (KNOWN_TABLES.some((table) => same(table, path)) && isTable(value)) return;
    if (KNOWN_LEAVES.some((leaf) => same(leaf, path)) && !isTable(value)) return;
    if (isTable(value)) {
      for (const [key, inner] of Object.entries(value)) walk(inner, [...path, key]);
      return;
    }
    out.push({ key: path.join("."), value: tomlText(value) });
  };
  walk(doc, []);
  return out;
}

/** A value as it would read in the file. */
export function tomlText(value: unknown): string {
  return typeof value === "string" ? JSON.stringify(value) : (JSON.stringify(value) ?? "");
}

const KNOWN_LEAVES = [COMMAND, SHELL, CAPTURE_ENABLED, TIMEOUT_SECS, ["version"]];
const KNOWN_TABLES = [ENV, AGENT_ENV];

const keyOf = (path: Path) => JSON.stringify(path);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function isTable(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
