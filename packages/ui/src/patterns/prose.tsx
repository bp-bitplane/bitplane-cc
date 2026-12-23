import {
  Check,
  Copy,
  Image as ImageIcon,
  Info,
  Lightbulb,
  type LucideIcon,
  MessageSquareWarning,
  OctagonAlert,
  TriangleAlert,
} from "lucide-react";
import { type ReactNode, type Ref, useEffect, useState } from "react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";

/**
 * Rendered Markdown. Styles the plain elements a renderer emits (GFM included),
 * so only code blocks, callouts, front matter and local images need a component.
 */
export function Prose({
  variant = "chat",
  className,
  children,
}: {
  /** `chat` keeps headings near the text's size; `document` gives them a page's scale. */
  variant?: "chat" | "document";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        TEXT,
        LISTS,
        TASKS,
        BLOCKS,
        CODE,
        TABLES,
        FOOTNOTES,
        HEADINGS[variant],
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A Markdown file as a page: a readable column that scrolls. */
export function DocumentPane({
  note,
  ref,
  children,
}: {
  /** Which side of a diff this is, e.g. "Before". */
  note?: string;
  /** The scroll container, for scrolling to an anchor. */
  ref?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <div ref={ref} className="min-h-0 min-w-0 flex-1 overflow-auto">
      {note && (
        <div className="sticky top-0 z-10 border-b bg-panel px-3 py-1.5 text-sm text-muted-foreground">
          {note}
        </div>
      )}
      <article className="mx-auto max-w-184 px-8 pt-8 pb-16">
        <Prose variant="document">{children}</Prose>
      </article>
    </div>
  );
}

/** A fenced code block; its language and Copy show on hover or focus. */
export function CodeBlock({
  lang,
  onCopy,
  children,
}: {
  lang?: string;
  onCopy?: () => void;
  /** The code, as text or highlighted spans. */
  children: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="group/code relative">
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: WebKit only scrolls a focusable block from the keyboard */}
      <pre tabIndex={0}>
        <code>{children}</code>
      </pre>
      <div className="absolute top-px right-px flex items-center gap-1 rounded-md bg-panel p-1 pl-2 opacity-0 group-focus-within/code:opacity-100 group-hover/code:opacity-100">
        {lang && <span className="text-xs text-muted-foreground select-none">{lang}</span>}
        {onCopy && (
          <IconButton
            label={copied ? "Copied" : "Copy"}
            className="focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
            onClick={() => {
              onCopy();
              setCopied(true);
            }}
          >
            {copied ? <Check className="text-success" /> : <Copy />}
          </IconButton>
        )}
      </div>
    </div>
  );
}

export type CalloutKind = "note" | "tip" | "important" | "warning" | "caution";

/** GitHub's `> [!NOTE]` alerts. */
export function Callout({ kind, children }: { kind: CalloutKind; children: ReactNode }) {
  const { label, icon: Icon, bar, text } = CALLOUTS[kind];
  return (
    <div role="note" aria-label={label} className={cn("border-l-2 pl-4", bar)}>
      <div className={cn("mb-1 flex items-center gap-1.5 text-base font-semibold", text)}>
        <Icon className="size-3.5" aria-hidden />
        {label}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

/** A file's YAML front matter, above its title. */
export function FrontMatter({ entries }: { entries: [key: string, value: ReactNode][] }) {
  return (
    <dl className="mb-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-md border px-3 py-2 text-sm">
      {entries.map(([key, value]) => (
        <div key={key} className="col-span-2 grid grid-cols-subgrid">
          <dt className="text-muted-foreground">{key}</dt>
          <dd className="whitespace-pre-wrap">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Stands in for an image the webview can't load, such as one in the plane. */
export function ImageChip({ src, alt }: { src: string; alt?: string }) {
  return (
    <span
      role="img"
      aria-label={alt || src}
      title={src}
      className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-card px-2 py-0.5 align-middle text-sm"
    >
      <ImageIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      {alt && <span className="truncate">{alt}</span>}
      <span className="truncate font-mono text-muted-foreground">{src}</span>
    </span>
  );
}

const CALLOUTS: Record<
  CalloutKind,
  { label: string; icon: LucideIcon; bar: string; text: string }
> = {
  note: { label: "Note", icon: Info, bar: "border-info", text: "text-info" },
  tip: { label: "Tip", icon: Lightbulb, bar: "border-success", text: "text-success" },
  important: {
    label: "Important",
    icon: MessageSquareWarning,
    bar: "border-primary",
    text: "text-primary-text",
  },
  warning: { label: "Warning", icon: TriangleAlert, bar: "border-warning", text: "text-warning" },
  caution: {
    label: "Caution",
    icon: OctagonAlert,
    bar: "border-destructive",
    text: "text-destructive",
  },
};

const TEXT = cn(
  "flex flex-col gap-3 text-lg leading-6 wrap-break-word select-text",
  "[&_strong]:font-semibold [&_del]:text-muted-foreground",
  "[&_a]:text-primary-text [&_a]:underline [&_a]:decoration-primary/50 [&_a]:underline-offset-3 [&_a:hover]:decoration-current",
);

const LISTS = cn(
  "[&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6 [&_li::marker]:text-muted-foreground",
  "[&_li+li]:mt-1 [&_li:has(>p)+li]:mt-3 [&_li>ol]:mt-1 [&_li>ul]:mt-1 [&_li>*+p]:mt-2 [&_li>p+*]:mt-2",
);

/** remark-gfm's class names. Native disabled checkboxes grey out, so the box is drawn. */
const TASKS = cn(
  "[&_.contains-task-list]:list-none [&_.contains-task-list]:pl-0 [&_.contains-task-list_.contains-task-list]:pl-6",
  "[&_.task-list-item_input]:mr-1 [&_.task-list-item_input]:inline-grid [&_.task-list-item_input]:size-3.5 [&_.task-list-item_input]:appearance-none [&_.task-list-item_input]:place-items-center [&_.task-list-item_input]:rounded-sm [&_.task-list-item_input]:border [&_.task-list-item_input]:border-input [&_.task-list-item_input]:-mt-0.5 [&_.task-list-item_input]:align-middle",
  "[&_.task-list-item_input:checked]:border-primary [&_.task-list-item_input:checked]:bg-primary [&_.task-list-item_input:checked]:before:text-xs [&_.task-list-item_input:checked]:before:leading-none [&_.task-list-item_input:checked]:before:font-bold [&_.task-list-item_input:checked]:before:text-primary-foreground [&_.task-list-item_input:checked]:before:content-['✓']",
);

const BLOCKS = cn(
  "[&_blockquote]:flex [&_blockquote]:flex-col [&_blockquote]:gap-3 [&_blockquote]:border-l-2 [&_blockquote]:border-input [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground",
  "[&_hr]:my-3 [&_hr]:border-t [&_img]:max-w-full [&_img]:rounded-md",
);

const CODE = cn(
  "[&_code]:font-mono [&_:not(pre)>code]:rounded-sm [&_:not(pre)>code]:bg-accent [&_:not(pre)>code]:box-decoration-clone [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:text-[0.87em] [&_:not(pre)>code]:leading-none",
  "[&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:bg-panel [&_pre]:p-3 [&_pre]:text-sm [&_pre]:leading-5",
);

/** Rows are ruled, not boxed; a table wider than the column scrolls on its own. */
const TABLES = cn(
  "[&_table]:block [&_table]:max-w-full [&_table]:overflow-auto [&_table]:border-collapse [&_table]:text-base",
  "[&_th]:border-b [&_th]:border-input [&_th]:py-1.5 [&_th]:pr-6 [&_th]:text-left [&_th]:font-semibold",
  "[&_td]:border-b [&_td]:py-1.5 [&_td]:pr-6 [&_td]:align-top [&_tbody_tr:last-child_td]:border-b-0",
);

const FOOTNOTES =
  "[&_sup]:text-xs [&_sup]:leading-none [&_sup_a]:no-underline [&_.footnotes]:mt-6 [&_.footnotes]:border-t [&_.footnotes]:pt-3 [&_.footnotes]:text-base [&_.footnotes]:text-muted-foreground";

const HEADINGS = {
  chat: cn(
    "[&_:is(h1,h2,h3,h4,h5,h6)]:mt-2 [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&>:first-child]:mt-0",
    "[&_h1]:text-xl [&_:is(h4,h5,h6)]:text-base",
  ),
  document: cn(
    "[&_[id]]:scroll-mt-10 [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold",
    "[&_h1]:mt-6 [&_h1]:text-2xl [&_h2]:mt-6 [&_h2]:text-xl [&_h3]:mt-3 [&_:is(h4,h5,h6)]:mt-2 [&_:is(h4,h5,h6)]:text-base [&_:is(h4,h5,h6)]:text-muted-foreground",
    "[&>:first-child]:mt-0 [&>dl+h1]:mt-0",
  ),
};
