import { PlaneBadges as Badges } from "@bitplane/ui/patterns";
import type { PlaneRow } from "../ipc";

export function PlaneBadges({ plane, sessionCount }: { plane: PlaneRow; sessionCount?: number }) {
  return (
    <Badges
      kind={plane.kind === "plane" ? "ready" : plane.kind}
      findings={plane.findings}
      sessionCount={sessionCount}
    />
  );
}
