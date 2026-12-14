import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "#lib/cn";

function Input({ className, ...props }: InputPrimitive.Props) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        "h-7 w-full min-w-0 select-text rounded-sm border border-input bg-background px-2 text-base text-foreground outline-none placeholder:text-faint-foreground focus:border-primary disabled:opacity-30 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
