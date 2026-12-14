import { readFileSync } from "node:fs";
import { contrastRatio } from "./contrast";

const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8");
const themes = {
  dark: tokens(/:root,\s*\[data-theme="dark"\]\s*\{([^}]*)\}/),
  light: tokens(/\[data-theme="light"\]\s*\{([^}]*)\}/),
};

const TEXT = 4.5;
const NON_TEXT = 3;

const pairs: [fg: string, bg: string, min: number][] = [
  ["foreground", "background", TEXT],
  ["foreground", "sidebar", TEXT],
  ["foreground", "card", TEXT],
  ["foreground", "accent", TEXT],
  ["muted-foreground", "background", TEXT],
  ["muted-foreground", "sidebar", TEXT],
  ["muted-foreground", "card", TEXT],
  ["muted-foreground", "accent", TEXT],
  ["primary-foreground", "primary", TEXT],
  ["primary-foreground", "primary-hover", TEXT],
  ["primary-text", "background", TEXT],
  ["primary-text", "sidebar", TEXT],
  ["primary-text", "card", TEXT],
  ["primary", "background", NON_TEXT],
  ...["destructive", "warning", "success", "info"].flatMap((status): [string, string, number][] => [
    [status, "background", TEXT],
    [status, "card", TEXT],
  ]),
  ["destructive", "destructive-bg", TEXT],
  ["warning", "warning-bg", TEXT],
  ["success", "success-bg", TEXT],
  ["info", "info-bg", TEXT],
  ...[1, 2, 3, 4, 5, 6].map((n): [string, string, number] => [`host-${n}`, "sidebar", NON_TEXT]),
  ["terminal-foreground", "terminal-background", TEXT],
  // ANSI 0, 7, 8 and 15 are the neutral greys terminals deliberately keep near one background.
  ...[1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14].map((n): [string, string, number] => [
    `terminal-ansi-${n}`,
    "terminal-background",
    NON_TEXT,
  ]),
];

describe.each(Object.entries(themes))("%s theme", (_, theme) => {
  it.each(pairs)("%s on %s reaches %s:1", (fg, bg, min) => {
    expect(contrastRatio(theme(fg), theme(bg))).toBeGreaterThanOrEqual(min);
  });

  it("keeps faint-foreground at the dark theme's existing 2.8:1 floor", () => {
    expect(contrastRatio(theme("faint-foreground"), theme("background"))).toBeGreaterThanOrEqual(
      2.8,
    );
  });
});

function tokens(block: RegExp): (name: string) => string {
  const body = css.match(block)?.[1];
  if (!body) throw new Error(`theme.css has no block matching ${block}`);
  const vars = new Map(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value?.trim()]),
  );
  const resolve = (name: string): string => {
    const value = vars.get(name);
    if (!value) throw new Error(`--${name} is not defined`);
    // var(--a, fallback) resolves to --a when this block defines it, else to the fallback.
    const ref = value.match(/^var\(--([\w-]+)(?:,\s*(.+))?\)$/);
    if (!ref) return value;
    const [, target, fallback] = ref;
    return target && vars.has(target) ? resolve(target) : (fallback ?? "");
  };
  return resolve;
}
