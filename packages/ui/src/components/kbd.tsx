import type { ComponentProps } from "react";
import { cn } from "#lib/cn";

function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-4 min-w-4 items-center justify-center rounded-sm border border-input px-1 font-sans text-xs text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export { Kbd };
