import type { ReactNode } from "react";
import { cn } from "#lib/cn";
import type { Tone } from "../tone";

/** A note at the top of a Settings page: the file is invalid, or saved values wait for a restart. */
export function SettingsNotice({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div
      role="note"
      className={cn(
        "rounded-lg border px-3 py-2 leading-relaxed",
        tone === "destructive" && "border-destructive-border bg-destructive-bg",
        tone === "warning" && "border-warning-border bg-warning-bg",
        tone === "pending" && "border-primary bg-primary-soft",
      )}
    >
      {children}
    </div>
  );
}
