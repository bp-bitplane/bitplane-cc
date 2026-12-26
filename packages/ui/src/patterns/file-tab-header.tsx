import { ExternalLink } from "lucide-react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";

export type FileView = "source" | "preview";
export type DiffLayout = "unified" | "split";

/** The bar above a File tab: its path, the Markdown view and diff layout toggles, Open in VS Code. */
export function FileTabHeader({
  path,
  renamedFrom,
  view,
  onViewChange,
  diffLayout,
  onDiffLayoutChange,
  onOpenInVsCode,
  vscodeDisabled,
  vscode = true,
}: {
  path: string;
  renamedFrom?: string;
  /** Shown for Markdown files. */
  view?: FileView;
  onViewChange?: (view: FileView) => void;
  /** Shown when the tab has a diff. */
  diffLayout?: DiffLayout;
  onDiffLayoutChange?: (layout: DiffLayout) => void;
  onOpenInVsCode?: () => void;
  /** Why VS Code can't open it, e.g. the plane isn't on this machine. */
  vscodeDisabled?: string;
  /** False where cc can't open an editor at all, such as in the browser. */
  vscode?: boolean;
}) {
  const shown = renamedFrom ? `${renamedFrom} → ${path}` : path;
  return (
    <header className="flex h-8 shrink-0 items-center gap-2 border-b pr-2 pl-3 text-sm">
      <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground" title={shown}>
        {shown}
      </span>
      {view && (
        <Segmented
          label="Markdown view"
          options={["source", "preview"]}
          value={view}
          onChange={onViewChange}
        />
      )}
      {diffLayout && (
        <Segmented
          label="Diff layout"
          options={["unified", "split"]}
          value={diffLayout}
          onChange={onDiffLayoutChange}
        />
      )}
      {vscode && (
        <IconButton
          label="Open in VS Code"
          title={vscodeDisabled ?? "Open in VS Code"}
          disabled={vscodeDisabled !== undefined}
          onClick={onOpenInVsCode}
        >
          <ExternalLink />
        </IconButton>
      )}
    </header>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: T[];
  value: T;
  onChange?: (value: T) => void;
}) {
  return (
    <fieldset
      aria-label={label}
      className="m-0 flex min-w-0 overflow-hidden rounded-sm border border-input p-0"
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange?.(option)}
          className={cn(
            "cursor-pointer px-2 py-0.5 text-xs text-muted-foreground",
            value === option && "bg-primary-soft text-foreground",
          )}
        >
          {option.charAt(0).toUpperCase() + option.slice(1)}
        </button>
      ))}
    </fieldset>
  );
}
