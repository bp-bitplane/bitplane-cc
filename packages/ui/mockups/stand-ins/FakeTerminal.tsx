/** Stands in for the Ghostty terminal: a static transcript in the terminal palette. */
export function FakeTerminal({
  lines = SHELL,
  cursor = true,
}: {
  lines?: Line[];
  cursor?: boolean;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-hidden bg-terminal-background px-3 py-2 font-mono text-sm leading-5 text-terminal-foreground select-text">
      {lines.map((line, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a static transcript
        <div key={i} className="whitespace-pre">
          {line.map(([text, ansi]) => (
            <span
              key={`${text}|${ansi}`}
              style={ansi === undefined ? undefined : { color: `var(--terminal-ansi-${ansi})` }}
            >
              {text}
            </span>
          ))}
        </div>
      ))}
      {cursor && (
        <span
          className="inline-block h-4 w-2 align-middle"
          style={{ background: "var(--terminal-cursor)" }}
        />
      )}
    </div>
  );
}

export type Line = [text: string, ansi?: number][];

export const SHELL: Line[] = [
  [
    ["~/planes/bitplane-cc-refactor", 6],
    [" on ", 8],
    ["alfonz/bitplane-cc-refactor", 5],
  ],
  [["❯ ", 2], ["pnpm dev"]],
  [[""]],
  [
    ["  VITE v7.3.7  ", 2],
    ["ready in 412 ms", 8],
  ],
  [[""]],
  [["  ➜  ", 2], ["Local:   "], ["http://localhost:1420/", 4]],
  [
    ["  ➜  ", 8],
    ["Network: use --host to expose", 8],
  ],
  [[""]],
  [
    ["12:04:31 ", 8],
    ["[vite] ", 6],
    ["hmr update ", 2],
    ["/src/App.tsx", 8],
  ],
];

export const CLAUDE: Line[] = [
  [["╭─────────────────────────────────────────────╮", 8]],
  [
    ["│ ", 8],
    ["✻ ", 3],
    ["Welcome to Claude Code", 15],
    ["                     │", 8],
  ],
  [["╰─────────────────────────────────────────────╯", 8]],
  [[""]],
  [["> ", 8], ["Move the theme tokens into @bitplane/ui"]],
  [[""]],
  [["⏺ ", 2], ["I'll start by reading src/theme.css."]],
  [
    ["  ⎿  ", 8],
    ["Read 108 lines", 8],
  ],
  [[""]],
  [["⏺ ", 2], ["Update(packages/ui/src/theme.css)"]],
  [
    ["  ⎿  ", 8],
    ["Updated with ", 8],
    ["42 additions", 2],
    [" and ", 8],
    ["3 removals", 1],
  ],
  [[""]],
  [
    ["✶ ", 3],
    ["Thinking… ", 3],
    ["(esc to interrupt)", 8],
  ],
];

export const EXITED: Line[] = [
  ...SHELL.slice(0, 2),
  [["error: ", 1], ["listen EADDRINUSE: address already in use :::1420"]],
  [[" ELIFECYCLE ", 1], [" Command failed with exit code 1."]],
];
