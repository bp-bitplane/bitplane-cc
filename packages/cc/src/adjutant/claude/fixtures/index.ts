import type { AdjutantRecord } from "../../record";

const FILES = import.meta.glob<string>("./*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const FIXTURES = Object.keys(FILES).map((path) => path.slice(2, -".jsonl".length));

export function fixture(name: string): AdjutantRecord[] {
  const file = FILES[`./${name}.jsonl`];
  if (file === undefined) throw new Error(`No fixture ${name}`);
  return file
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
}

/** A fixture up to and including its `nth` record of a type. */
export function fixtureTo(name: string, type: string, nth = 1): AdjutantRecord[] {
  const records = fixture(name);
  const found = records.flatMap((record, i) => (recordType(record) === type ? [i] : []));
  const at = found[nth - 1];
  if (at === undefined) throw new Error(`Fixture ${name} has no ${type} number ${nth}`);
  return records.slice(0, at + 1);
}

export function recordType({ m }: AdjutantRecord): string | undefined {
  return (m as { type?: string }).type;
}
