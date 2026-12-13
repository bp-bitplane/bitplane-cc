import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "#lib/cn";

const badgeVariants = cva("inline-flex shrink-0 items-center gap-1 text-xs whitespace-nowrap", {
  variants: {
    variant: {
      count: "rounded-full border border-input px-1.5 font-mono text-muted-foreground",
      outline: "rounded-sm border border-input px-1 font-semibold text-muted-foreground",
      destructive: "rounded-sm bg-destructive-bg px-1 font-semibold text-destructive",
      warning: "rounded-sm bg-warning-bg px-1 font-semibold text-warning",
      primary: "rounded-sm px-1 font-semibold text-primary",
    },
  },
  defaultVariants: { variant: "outline" },
});

function Badge({
  className,
  variant,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
