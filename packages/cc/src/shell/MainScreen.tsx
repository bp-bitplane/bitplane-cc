import { Button } from "@bitplane/ui";
import { CreateProgress, EmptyState, FailureEnvelope } from "@bitplane/ui/patterns";
import type { ReactNode } from "react";
import { labelFor, type Platform } from "../keymap";
import { CREATE_PHASES, type Envelope, type MainView } from "./mainView";

export interface MainActions {
  onRetry?: (hostId: string) => void;
  onCreatePlane?: () => void;
  onNewSession?: () => void;
  onCancelJob?: (hostId: string, job: string) => void;
  onDismissJob?: (hostId: string, job: string) => void;
}

/** The screen in the main area when no tab is on it, or the placeholder over a plane's tabs. */
export function MainScreen({
  view,
  gatewayUrl,
  root,
  platform,
  actions = {},
}: {
  view: MainView;
  gatewayUrl: string;
  /** Whose shortcuts the screens name. */
  platform: Platform;
  /** The selected plane's root, for the placeholder over its tabs. */
  root?: string;
  actions?: MainActions;
}) {
  const retry = (hostId: string) => (
    <Button onClick={() => actions.onRetry?.(hostId)}>Retry</Button>
  );
  const createPlane = actions.onCreatePlane && (
    <Button variant="primary" onClick={actions.onCreatePlane}>
      Create plane ({labelFor(platform, "createPlane")})
    </Button>
  );
  const newSession = (
    <Button variant="primary" onClick={actions.onNewSession}>
      New session
    </Button>
  );

  switch (view.screen) {
    case "connecting":
      return (
        <EmptyState title="Connecting to the gateway" tone="loading">
          <code>{gatewayUrl}</code>
        </EmptyState>
      );
    case "gatewayFailed":
      return (
        <EmptyState title="Can't reach the gateway" tone="error">
          <code>{gatewayUrl}</code>
          <pre className="mt-2 text-left text-xs whitespace-pre-wrap">{view.message}</pre>
        </EmptyState>
      );
    case "bpUnavailable":
      return (
        <EmptyState tone="error" title="bp isn't available">
          <p>{view.reason}</p>
        </EmptyState>
      );
    case "gitMissing":
      return (
        <EmptyState tone="error" title="git is missing or too old" actions={retry(view.hostId)}>
          <p>{view.message}</p>
          <p>bp needs git 2.36 or newer.</p>
        </EmptyState>
      );
    case "listFailed":
      return (
        <EmptyState tone="error" title="Couldn't list planes" actions={retry(view.hostId)}>
          <p>{view.message}</p>
        </EmptyState>
      );
    case "noPlanes":
      return (
        <EmptyState title="No planes yet" actions={createPlane}>
          <p>
            Nothing in {view.planesDir}. Create your first plane, or create one with bp in a
            terminal; it appears here automatically.
          </p>
        </EmptyState>
      );
    case "planesDirMissing":
      return (
        <EmptyState title="Planes directory not found" actions={createPlane}>
          <p>
            {view.planesDir} doesn't exist. Create a plane to create it, or set planes_dir in
            bitplane config.
          </p>
        </EmptyState>
      );
    case "selectPlane":
      return (
        <EmptyState title="Select a plane">
          <p>
            Pick a plane in the sidebar, or press {labelFor(platform, "palette")} to switch to one.
          </p>
        </EmptyState>
      );
    case "loading":
      return <EmptyState tone="loading" title={`Loading ${view.planeId}…`} />;
    case "creating":
    case "createFailed":
      return <CreateScreen view={view} actions={actions} />;
    case "gone":
      return (
        <EmptyState title={`${view.planeId} is gone`}>
          <p>Its plane root no longer exists and it has no running sessions.</p>
        </EmptyState>
      );
    case "noSessions":
      return (
        <EmptyState title={`No sessions in ${view.planeId}`} actions={newSession}>
          <p>Press {labelFor(platform, "newTab")} to start a terminal or an agent in the plane.</p>
        </EmptyState>
      );
    case "tabs":
      return (
        <EmptyState title={view.planeId} actions={newSession}>
          <code>{root}</code>
        </EmptyState>
      );
  }
}

/** A plane being created: its phases, live log and Cancel; or how it ended, and Dismiss. */
function CreateScreen({
  view,
  actions,
}: {
  view: Extract<MainView, { screen: "creating" | "createFailed" }>;
  actions: MainActions;
}) {
  const { hostId, planeId, job } = view;
  const log = view.log ?? "";
  const dismiss = <Button onClick={() => actions.onDismissJob?.(hostId, job.id)}>Dismiss</Button>;

  switch (job.status.state) {
    case "partial":
      return (
        <CreateProgress
          title={`${planeId} was left half-created`}
          log={log}
          failure={
            <FailureDetails envelope={view.envelope}>
              <p className="m-0">
                cc never destroys planes. Remove what's left with{" "}
                <code className="font-mono">bp destroy {planeId}</code>, then create it again.
              </p>
            </FailureDetails>
          }
          actions={dismiss}
        />
      );
    case "nothingCreated":
      return (
        <CreateProgress
          title={`${planeId} wasn't created`}
          startedBy={view.startedBy}
          log={log}
          failure={<FailureDetails envelope={view.envelope} />}
          actions={dismiss}
        />
      );
    case "failed":
    case "unknown":
      return (
        <CreateProgress
          title={`Creating ${planeId} failed`}
          startedBy={view.startedBy}
          log={log}
          failure={
            <p className="m-0">
              bp gave no answer (
              {job.status.state === "failed"
                ? job.status.reason
                : "the daemon reports a state this cc doesn't know"}
              ). Check the plane with <code className="font-mono">bp list</code> before creating it
              again.
            </p>
          }
          actions={dismiss}
        />
      );
    default:
      return (
        <CreateProgress
          title={`Creating ${planeId}…`}
          phases={CREATE_PHASES.map((p) => p.label)}
          current={view.phase}
          startedBy={view.startedBy}
          log={log}
          actions={
            job.status.state === "running" ? (
              <Button onClick={() => actions.onCancelJob?.(hostId, job.id)}>Cancel</Button>
            ) : (
              dismiss
            )
          }
        />
      );
  }
}

/** bp's error envelope: its message, each problem (subject in bold), and the remedy. */
function FailureDetails({ envelope, children }: { envelope?: Envelope; children?: ReactNode }) {
  if (!envelope) return children;
  return (
    <FailureEnvelope
      message={envelope.message}
      remedy={envelope.remedy ?? undefined}
      details={envelope.problems.map((problem) => (
        <>
          {problem.subject && <strong>{problem.subject}: </strong>}
          {problem.message}
        </>
      ))}
    >
      {children}
    </FailureEnvelope>
  );
}
