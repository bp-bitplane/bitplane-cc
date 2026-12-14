import { ChevronDown, ChevronRight, File, Folder } from "lucide-react";

/** Stands in for @pierre/trees: a static tree with git status colours. */
export function FakeTree({ rows = TREE }: { rows?: TreeRow[] }) {
  return (
    <ul aria-label="Files" className="m-0 list-none p-0 py-1 text-sm">
      {rows.map(({ name, depth, folder, open, status, selected }) => (
        <li
          key={`${depth}-${name}`}
          data-selected={selected || undefined}
          className="flex h-6 items-center gap-1 pr-2 data-selected:bg-primary-soft"
          style={{
            paddingLeft: 8 + depth * 12,
            color: status ? `var(--${STATUS[status]})` : undefined,
          }}
        >
          {folder ? (
            open ? (
              <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
            )
          ) : (
            <span className="w-3 shrink-0" />
          )}
          {folder ? (
            <Folder className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <File className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">{name}</span>
          {status && <span className="ml-auto font-mono text-xs">{status}</span>}
        </li>
      ))}
    </ul>
  );
}

export interface TreeRow {
  name: string;
  depth: number;
  folder?: boolean;
  open?: boolean;
  status?: "M" | "A" | "D" | "U";
  selected?: boolean;
}

export const TREE: TreeRow[] = [
  { name: "bitplane-cc", depth: 0, folder: true, open: true },
  { name: "packages", depth: 1, folder: true, open: true },
  { name: "ui", depth: 2, folder: true, open: true },
  { name: "src", depth: 3, folder: true },
  { name: "package.json", depth: 3, status: "A" },
  { name: "README.md", depth: 3, status: "A" },
  { name: "src", depth: 1, folder: true, open: true },
  { name: "App.tsx", depth: 2 },
  { name: "theme.css", depth: 2, status: "M", selected: true },
  { name: "main.tsx", depth: 2 },
  { name: "biome.json", depth: 1, status: "M" },
  { name: "package.json", depth: 1, status: "M" },
  { name: "pnpm-workspace.yaml", depth: 1, status: "M" },
  { name: "old-notes.md", depth: 1, status: "D" },
  { name: "scratch.ts", depth: 1, status: "U" },
];

const STATUS = { M: "warning", A: "success", D: "destructive", U: "info" } as const;
