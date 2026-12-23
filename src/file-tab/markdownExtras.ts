/** Markdown that react-markdown and remark-gfm leave alone: front matter and GitHub's alerts. */
import type { CalloutKind } from "@bitplane/ui/patterns";

export interface FrontMatterSplit {
  entries: [key: string, value: string][];
  body: string;
}

/**
 * Splits the YAML block off the top of a file, for display only: top-level keys
 * with their values as written. Anything else between the fences isn't front
 * matter, and stays in the body.
 */
export function splitFrontMatter(source: string): FrontMatterSplit {
  const plain = { entries: [], body: source };
  const match = FRONT_MATTER.exec(source);
  if (!match) return plain;

  const entries: { key: string; value: string; rest: string[] }[] = [];
  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    const pair = PAIR.exec(line);
    const last = entries.at(-1);
    if (pair) entries.push({ key: pair[1] ?? "", value: pair[2] ?? "", rest: [] });
    else if (last && /^(\s|- |-$|$)/.test(line)) last.rest.push(line);
    else if (line !== "" && !line.startsWith("#")) return plain;
  }
  if (entries.length === 0) return plain;
  return {
    entries: entries.map(({ key, value, rest }) => [key, valueText(value.trim(), rest)]),
    body: source.slice(match[0].length),
  };
}

/** Marks a `> [!NOTE]` blockquote with `data-callout` and drops the marker. Top level only, as on GitHub. */
export function remarkCallouts() {
  return (tree: Node) => {
    for (const quote of tree.children ?? []) {
      const paragraph = quote.children?.[0];
      const text = paragraph?.children?.[0];
      if (quote.type !== "blockquote" || paragraph?.type !== "paragraph" || text?.type !== "text")
        continue;
      const marker = MARKER.exec(text.value ?? "");
      if (!marker) continue;
      text.value = text.value?.slice(marker[0].length);
      if (text.value === "") paragraph.children?.shift();
      if (paragraph.children?.[0]?.type === "break") paragraph.children.shift();
      if (paragraph.children?.length === 0) quote.children?.shift();
      const kind = marker[1]?.toLowerCase() as CalloutKind;
      quote.data = { ...quote.data, hProperties: { dataCallout: kind } };
    }
  };
}

/** As much of an mdast node as `remarkCallouts` touches. */
interface Node {
  type: string;
  value?: string;
  children?: Node[];
  data?: object;
}

function valueText(value: string, rest: string[]): string {
  const lines = dedent(rest);
  if (/^>[+-]?$/.test(value)) return lines.join(" ").trim();
  if (value === "" || /^\|[+-]?$/.test(value)) return lines.join("\n").trim();
  const text = [value, ...lines].join(" ").trim();
  return /^(["']).*\1$/.test(text) && text.length > 1 ? text.slice(1, -1) : text;
}

function dedent(lines: string[]): string[] {
  const indents = lines.filter((line) => line.trim()).map((line) => line.search(/\S/));
  const indent = Math.min(...indents);
  return lines.map((line) => line.slice(indent));
}

const FRONT_MATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const PAIR = /^([\w$][\w$ ./-]*):(?:[ \t]+(.*))?$/;
const MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i;
