import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "#lib/cn";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-base outline-none disabled:cursor-default disabled:opacity-30 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-primary font-semibold text-primary-foreground hover:not-disabled:bg-primary-hover",
        ghost: "hover:not-disabled:bg-accent",
        outline: "border border-input hover:not-disabled:bg-accent",
        danger:
          "border border-destructive-border bg-destructive-bg font-semibold text-destructive hover:not-disabled:border-destructive",
        link: "text-primary hover:not-disabled:underline",
        icon: "text-muted-foreground hover:not-disabled:text-foreground aria-pressed:text-foreground",
      },
      size: {
        default: "h-7 px-3",
        sm: "h-6 px-2 text-sm",
        "icon-xs": "size-5 [&_svg:not([class*='size-'])]:size-3",
        icon: "size-6 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-8 [&_svg:not([class*='size-'])]:size-4",
      },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0" }],
    defaultVariants: { variant: "ghost", size: "default" },
  },
);

type ButtonProps = ButtonPrimitive.Props & VariantProps<typeof buttonVariants>;

function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

/** An icon-only button; `label` is its accessible name and tooltip text. */
function IconButton({
  label,
  size = "icon",
  ...props
}: Omit<ButtonProps, "variant" | "size" | "aria-label"> & {
  label: string;
  size?: "icon-xs" | "icon" | "icon-lg";
}) {
  return <Button variant="icon" size={size} aria-label={label} title={label} {...props} />;
}

export { Button, buttonVariants, IconButton };
