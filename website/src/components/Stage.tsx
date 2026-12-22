import { cn } from "@bitplane/ui";
import { TrafficLights } from "@bitplane/ui/screens";
import type { CSSProperties, ReactNode } from "react";
import styles from "./Stage.module.css";

/**
 * A decorative cc window drawn at `width`×`height` and scaled down to its column. Below `minScale`
 * it is cropped on the right instead, so its text stays readable.
 */
export default function Stage({
  width,
  height,
  minScale = 0.7,
  className,
  children,
}: {
  width: number;
  height: number;
  minScale?: number;
  className?: string;
  children: ReactNode;
}) {
  const size = {
    "--stage-width": `${width}px`,
    "--stage-height": `${height}px`,
    "--min-scale": minScale,
  } as CSSProperties;
  return (
    <div className={styles.container} style={size} aria-hidden inert>
      <div
        className={cn(
          styles.clip,
          "rounded-lg border border-input bg-background text-left shadow-lg select-none",
          className,
        )}
      >
        <div className={styles.stage}>
          <TrafficLights />
          {children}
        </div>
      </div>
    </div>
  );
}
