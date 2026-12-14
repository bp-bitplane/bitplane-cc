import { Button } from "@bitplane/ui";
import { EmptyState, FailureEnvelope, CreateProgress as Progress } from "@bitplane/ui/patterns";
import type { ErrorEnvelope, Phase } from "../ipc";
import { planeName } from "../store/hosts";
import { cancelCreate, dismissCreate, useStore } from "../store/store";

const PHASES: { phase: Phase; label: string }[] = [
  { phase: "fetching", label: "Fetching" },
  { phase: "addingWorktrees", label: "Adding worktrees" },
  { phase: "runningScripts", label: "Running scripts" },
];

/**
 * A plane being created: live log, phase, Cancel; or how it ended, when its
 * plane has no row of its own (a partial plane, or one never made).
 */
export function CreateProgress({ planeId }: { planeId: string }) {
  const create = useStore((s) => s.creates[planeId]);
  if (!create) return <EmptyState tone="loading" title={`Creating ${planeName(planeId)}…`} />;
  const name = planeName(planeId);
  const dismiss = <Button onClick={() => void dismissCreate(planeId)}>Dismiss</Button>;

  switch (create.status.kind) {
    case "partial":
      return (
        <Progress
          title={`${name} was left half-created`}
          log={create.log}
          failure={
            <>
              <EnvelopeDetails envelope={create.status.envelope} />
              <p className="m-0">
                The app never destroys planes. Remove what's left with{" "}
                <code className="font-mono">bp destroy {name}</code>, then create it again.
              </p>
            </>
          }
          actions={dismiss}
        />
      );
    case "nothingCreated":
      return (
        <Progress
          title={`${name} wasn't created`}
          startedBy={create.startedBy}
          log={create.log}
          failure={<EnvelopeDetails envelope={create.status.envelope} />}
          actions={dismiss}
        />
      );
    case "failed":
      return (
        <Progress
          title={`Creating ${name} failed`}
          startedBy={create.startedBy}
          log={create.log}
          failure={
            <p className="m-0">
              bp gave no answer ({create.status.reason}). Check the plane with{" "}
              <code className="font-mono">bp list</code> before creating it again.
            </p>
          }
          actions={dismiss}
        />
      );
    default:
      break;
  }

  return (
    <Progress
      title={`Creating ${name}…`}
      phases={PHASES.map((p) => p.label)}
      current={PHASES.findIndex((p) => p.phase === create.phase)}
      startedBy={create.startedBy}
      log={create.log}
      actions={
        create.status.kind === "running" ? (
          <Button onClick={() => void cancelCreate(planeId)}>Cancel</Button>
        ) : (
          dismiss
        )
      }
    />
  );
}

/** bp's error envelope: its message, each problem (subject in bold), and the remedy. */
export function EnvelopeDetails({
  envelope,
  boxed = false,
}: {
  envelope: ErrorEnvelope | null;
  boxed?: boolean;
}) {
  if (!envelope) return null;
  return (
    <FailureEnvelope
      boxed={boxed}
      message={envelope.message}
      remedy={envelope.remedy ?? undefined}
      details={envelope.problems.map((problem) => (
        <>
          {problem.subject && <strong>{problem.subject}: </strong>}
          {problem.message}
        </>
      ))}
    />
  );
}
