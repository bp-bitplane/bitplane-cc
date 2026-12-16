import { TriangleAlert } from "lucide-react";
import { Badge } from "#components/badge";

/** What bp knows about a plane: `ready` is a normal plane. */
export type PlaneKind = "ready" | "gone" | "draft" | "creating";

export function PlaneBadges({
  kind,
  stale = false,
  findings = [],
  sessionCount = 0,
}: {
  kind: PlaneKind;
  stale?: boolean;
  findings?: string[];
  sessionCount?: number;
}) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {stale && <Badge>stale</Badge>}
      {findings.length > 0 && (
        <span
          role="img"
          aria-label="findings"
          title={`bp list reported: ${findings.join(", ")}`}
          className="grid place-items-center text-warning"
        >
          <TriangleAlert size={13} />
        </span>
      )}
      {kind === "gone" && <Badge variant="destructive">gone</Badge>}
      {kind === "draft" && (
        <Badge title="No plane.toml yet: run bp create --here inside it">draft</Badge>
      )}
      {kind === "creating" && <Badge variant="primary">creating…</Badge>}
      {sessionCount > 0 && <Badge title={`${sessionCount} open sessions`}>{sessionCount}</Badge>}
    </span>
  );
}
