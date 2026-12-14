import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "#lib/cn";

const alertVariants = cva(
  "flex items-start gap-2 rounded-md border px-3 py-2 text-sm select-text",
  {
    variants: {
      variant: {
        warning: "border-warning-border bg-warning-bg text-warning",
        destructive: "border-destructive-border bg-destructive-bg text-destructive",
        info: "border-info-border bg-info-bg text-info",
        success: "border-success-border bg-success-bg text-success",
      },
    },
    defaultVariants: { variant: "info" },
  },
);

function Alert({
  className,
  variant,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role={variant === "destructive" ? "alert" : "status"}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Alert, alertVariants };
