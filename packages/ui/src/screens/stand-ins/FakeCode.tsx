import { CodeBlock } from "../../patterns";

/** Stands in for Shiki: enough TypeScript, CSS and shell to colour the stories' code. */
export function FakeCode({ lang, children }: { lang?: string; children: string }) {
  return (
    <CodeBlock lang={lang} onCopy={() => {}}>
      {lang
        ? children.split(TOKEN).map((part, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static code
            <span key={i} className={colour(part)}>
              {part}
            </span>
          ))
        : children}
    </CodeBlock>
  );
}

const TOKEN =
  /(\/\*.*?\*\/|\/\/.*|^# .*|"[^"]*"|@import\b|\b(?:export|function|return|const|new|import|from|number|string)\b|\b\d[\d_]*\b|\b\w+(?=\())/m;

function colour(part: string): string | undefined {
  if (/^(\/\*|\/\/|# )/.test(part)) return "text-muted-foreground";
  if (part.startsWith('"')) return "text-success";
  if (/^\d/.test(part)) return "text-warning";
  if (/^(@import|export|function|return|const|new|import|from|number|string)$/.test(part))
    return "text-primary";
  if (/^\w+$/.test(part) && FUNCTIONS.has(part)) return "text-info";
}

const FUNCTIONS = new Set(["backoff", "min", "random", "Map", "values", "map", "applyAccent"]);
