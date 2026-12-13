import { X } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "#components/button";

/** A member picked in Create plane's From projects form, with an optional per-member branch. */
export function ProjectChip({
  spec,
  branch = "",
  branchPlaceholder = "branch",
  onBranchChange,
  onRemove,
}: {
  spec: string;
  branch?: string;
  branchPlaceholder?: string;
  onBranchChange?: (branch: string) => void;
  onRemove?: () => void;
}) {
  return (
    <li className="flex max-w-full items-center gap-1 rounded-full bg-primary-soft py-0.5 pr-1 pl-2 font-mono text-sm text-primary-text">
      <span className="truncate" title={spec}>
        {spec}
      </span>
      <input
        aria-label={`Branch for ${spec}`}
        placeholder={branchPlaceholder}
        value={branch}
        spellCheck={false}
        onChange={(e) => onBranchChange?.(e.target.value)}
        className="h-5 w-27.5 rounded-full border border-input bg-background px-1.5 font-mono text-xs text-foreground outline-none select-text focus:border-primary"
      />
      <IconButton
        size="icon-xs"
        label={`Remove ${spec}`}
        onClick={onRemove}
        className="text-current hover:not-disabled:text-foreground"
      >
        <X />
      </IconButton>
    </li>
  );
}

export function ProjectChips({ children }: { children: ReactNode }) {
  return (
    <ul aria-label="Members" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {children}
    </ul>
  );
}
