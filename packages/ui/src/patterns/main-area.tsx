import type { ReactNode } from "react";
import { cn } from "#lib/cn";

/**
 * The area between the Sidebar and the Tool panel: the tab bar (or an empty drag strip under the
 * macOS title bar), the banner stack, and the active tab or screen.
 */
export function MainArea({
  tabBar,
  banners,
  children,
  dragStrip = false,
  className,
}: {
  tabBar?: ReactNode;
  banners?: ReactNode;
  children?: ReactNode;
  dragStrip?: boolean;
  className?: string;
}) {
  return (
    <main className={cn("flex min-w-0 flex-1 flex-col bg-background", className)}>
      {tabBar ?? (dragStrip && <div className="h-bar shrink-0 border-b" data-tauri-drag-region />)}
      {banners && <div className="flex shrink-0 flex-col">{banners}</div>}
      <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
    </main>
  );
}
