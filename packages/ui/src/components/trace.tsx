import type { ComponentProps } from "react";
import { cn } from "#lib/cn";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible";

/** The steps an agent took between two pieces of prose, one TraceLine each. */
function Trace({ className, ...props }: ComponentProps<"div">) {
  return (
    <div data-slot="trace" className={cn("flex w-full min-w-0 flex-col", className)} {...props} />
  );
}

function TraceLine({
  className,
  status,
  ...props
}: ComponentProps<"span"> & { status?: "running" | "error" | "interrupted" }) {
  return (
    <span
      data-slot="trace-line"
      data-status={status}
      className={cn(
        "flex h-6 w-full min-w-0 items-center gap-2 data-[status=error]:*:data-[slot=trace-title]:text-destructive",
        className,
      )}
      {...props}
    />
  );
}

function TraceIcon({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="trace-icon"
      className={cn(
        "flex size-3 shrink-0 items-center justify-center [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    />
  );
}

function TraceTitle({ className, ...props }: ComponentProps<"span">) {
  return <span data-slot="trace-title" className={cn("shrink-0", className)} {...props} />;
}

/** What the step ran on, or how much it did; it gives way when the line is too narrow. */
function TraceDescription({ className, ...props }: ComponentProps<"span">) {
  return (
    <span data-slot="trace-description" className={cn("min-w-0 truncate", className)} {...props} />
  );
}

function TraceCollapsible({ className, ...props }: ComponentProps<typeof Collapsible>) {
  return (
    <Collapsible
      data-slot="trace-collapsible"
      className={cn("flex w-full min-w-0 flex-col", className)}
      {...props}
    />
  );
}

/** Holds the TraceLine; `group-aria-expanded/trace` styles what is in it by the open state. */
function TraceCollapsibleTrigger({
  className,
  ...props
}: ComponentProps<typeof CollapsibleTrigger>) {
  return (
    <CollapsibleTrigger
      data-slot="trace-collapsible-trigger"
      className={cn(
        "group/trace -ml-1.5 flex w-[calc(100%+6px)] cursor-pointer flex-col rounded-sm pl-1.5 text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

function TraceCollapsibleContent({
  className,
  ...props
}: ComponentProps<typeof CollapsibleContent>) {
  return (
    <CollapsibleContent
      data-slot="trace-collapsible-content"
      className={cn("my-1 min-w-0", className)}
      {...props}
    />
  );
}

export {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
};
