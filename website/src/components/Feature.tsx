import { cn } from "@bitplane/ui";
import type { ReactNode } from "react";

export default function Feature({
  term,
  title,
  visual,
  flip = false,
  children,
}: {
  term: string;
  title: string;
  visual: ReactNode;
  flip?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="grid items-center gap-8 border-t py-16 lg:grid-cols-2 lg:gap-16 lg:py-24">
      <div className={cn(flip && "lg:order-2")}>
        <p className="mb-2 font-mono text-sm text-primary">{term}</p>
        <h2 className="mb-4 text-title font-semibold tracking-tight">{title}</h2>
        <div className="space-y-3 text-body text-muted-foreground">{children}</div>
      </div>
      <div className={cn("min-w-0", flip && "lg:order-1")}>{visual}</div>
    </section>
  );
}
