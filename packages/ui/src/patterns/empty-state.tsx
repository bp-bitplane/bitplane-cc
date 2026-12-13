import { LoaderCircle, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "#lib/cn";

/** A centred message filling its area: empty, loading and error screens. */
export function EmptyState({
  title,
  children,
  actions,
  tone = "default",
  className,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  tone?: "default" | "loading" | "error";
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : tone === "loading" ? "status" : undefined}
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center select-text",
        className,
      )}
    >
      {tone === "loading" && (
        <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-hidden />
      )}
      {tone === "error" && <TriangleAlert className="size-4 text-destructive" aria-hidden />}
      <h2 className="m-0 text-lg font-bold tracking-tight">{title}</h2>
      {children && <div className="max-w-115 text-muted-foreground">{children}</div>}
      {actions && <div className="mt-2 flex gap-2">{actions}</div>}
    </div>
  );
}
