import type { ComponentProps } from "react";
import { cn } from "#lib/cn";

/** A native `<select>` styled as an Input, for short required choices like a plane's host. */
function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-7 w-full min-w-0 cursor-pointer rounded-md border border-input bg-background px-1.5 text-base text-foreground outline-none focus:border-primary disabled:opacity-30 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
