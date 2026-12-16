import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "#lib/cn";

const badgeVariants = cva(
  "inline-flex h-4.5 shrink-0 items-center gap-1 border border-transparent text-xs whitespace-nowrap",
  {
    variants: {
      variant: {
        outline: "rounded-sm border-input px-1 font-semibold text-muted-foreground",
        destructive: "rounded-sm bg-destructive-bg px-1 font-semibold text-destructive",
        warning: "rounded-sm bg-warning-bg px-1 font-semibold text-warning",
        primary: "rounded-sm px-1 font-semibold text-primary",
      },
    },
    defaultVariants: { variant: "outline" },
  },
);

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
