/** Stands in for @pierre/diffs: a unified diff coloured with the status tokens. */
export function FakeDiff({ lines = DIFF }: { lines?: DiffLine[] }) {
  return (
    <div className="min-h-0 flex-1 overflow-hidden py-1 font-mono text-sm leading-5 select-text">
      {lines.map(([kind, oldNo, newNo, text], i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: a static diff
          key={i}
          className={`flex whitespace-pre ${KIND[kind].row}`}
        >
          <span className="w-10 shrink-0 pr-2 text-right text-faint-foreground">{oldNo}</span>
          <span className="w-10 shrink-0 pr-2 text-right text-faint-foreground">{newNo}</span>
          <span className={`w-4 shrink-0 ${KIND[kind].mark}`}>{kind === "@" ? "" : kind}</span>
          <span className={KIND[kind].text}>{text}</span>
        </div>
      ))}
    </div>
  );
}

export type DiffLine = [kind: " " | "+" | "-" | "@", oldNo: string, newNo: string, text: string];

export const DIFF: DiffLine[] = [
  ["@", "", "", "@@ -1,9 +1,11 @@ :root {"],
  [" ", "1", "1", ":root {"],
  ["-", "2", "", "  color-scheme: dark;"],
  ["-", "3", "", "  --bg: #000;"],
  ["-", "4", "", "  --panel: #080808;"],
  ["+", "", "2", "  /* Moved to @bitplane/ui; see packages/ui/src/theme.css. */"],
  ["+", "", "3", "  --bar-height: 40px;"],
  [" ", "5", "4", "  --raised: #121212;"],
  [" ", "6", "5", "  --hover: #161616;"],
  [" ", "7", "6", "  --line: #222;"],
  ["@", "", "", "@@ -40,6 +39,8 @@ body {"],
  [" ", "40", "39", "  font: 13px var(--sans);"],
  ["+", "", "40", "  background: var(--background);"],
  ["+", "", "41", "  color: var(--foreground);"],
  [" ", "41", "42", "  -webkit-font-smoothing: antialiased;"],
];

const KIND: Record<DiffLine[0], { row: string; mark: string; text: string }> = {
  "+": { row: "bg-success-bg", mark: "text-success", text: "" },
  "-": { row: "bg-destructive-bg", mark: "text-destructive", text: "" },
  " ": { row: "", mark: "", text: "" },
  "@": { row: "", mark: "", text: "text-info" },
};
