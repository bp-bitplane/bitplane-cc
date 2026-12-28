import { useAtomSet } from "@effect/atom-react";
import { Cause, Exit } from "effect";
import { useCallback, useEffect, useRef } from "react";
import { PlaneExists } from "../../backend/clients/rpcMethods";
import type { DaemonStateData } from "../../backend/state/DaemonState";
import {
  createDraftAtom,
  createPlaneAtom,
  dismissJobAtom,
  planeProjectsAtom,
  selectPlaneAtom,
} from "../app/atoms";
import { createEnvelope, logText } from "../shell/mainView";
import type { HostsView } from "../shell/sidebarView";
import type { SelectedPlane } from "../state/UiState";
import type { CreateProblem, ProjectsResult } from "./CreatePlaneDialog";
import { type CreateForm, createFailure, createRequest, emptyForm } from "./createPlane";
import type { DialogState } from "./dialogState";

// A create this cc started is dismissed once it succeeds; one that creates nothing reopens the
// dialog with bp's reason.
export function useCreatePlane({
  daemons,
  hosts,
  selected,
  dialog,
  setDialog,
}: {
  daemons: ReadonlyMap<string, DaemonStateData | undefined>;
  hosts: HostsView;
  selected: SelectedPlane | null;
  dialog: DialogState | null;
  setDialog: (dialog: DialogState | null) => void;
}) {
  const planeProjects = useAtomSet(planeProjectsAtom, { mode: "promiseExit" });
  const createPlane = useAtomSet(createPlaneAtom, { mode: "promiseExit" });
  const createDraft = useAtomSet(createDraftAtom, { mode: "promiseExit" });
  const dismissJob = useAtomSet(dismissJobAtom);
  const selectPlane = useAtomSet(selectPlaneAtom);
  // The creates this cc started, by job, with what to reopen the dialog with.
  const started = useRef(new Map<string, Started>());

  useEffect(() => {
    for (const [id, create] of started.current) {
      const data = daemons.get(create.form.hostId);
      const job = data?.jobs?.get(id);
      if (job === undefined || job.status.state === "running") continue;
      started.current.delete(id);
      const plane = { hostId: create.form.hostId, planeId: create.form.id };
      const onScreen = selected?.hostId === plane.hostId && selected.planeId === plane.planeId;
      if (job.status.state === "succeeded") {
        dismissJob({ hostId: plane.hostId, job: id });
        if (onScreen && dialog === null) setDialog({ kind: "launcher", ...plane });
      } else if (job.status.state === "nothingCreated") {
        dismissJob({ hostId: plane.hostId, job: id });
        if (onScreen) selectPlane(null);
        const log = data?.jobLog?.job === id ? logText(data.jobLog) : undefined;
        setDialog({
          kind: "create",
          initial: create.form,
          failure: createFailure(createEnvelope(job), log),
          duplicateOf: create.duplicateOf,
        });
      }
    }
  });

  const loadProjects = useCallback(
    async (hostId: string): Promise<ProjectsResult> => {
      const exit = await planeProjects({ hostId });
      return Exit.isSuccess(exit)
        ? { kind: "loaded", projects: exit.value }
        : { kind: "failed", error: message(exit.cause) };
    },
    [planeProjects],
  );

  const onCreate = async (
    form: CreateForm & { readonly hostId: string },
    duplicateOf: string | undefined,
  ): Promise<CreateProblem | undefined> => {
    const plane = { hostId: form.hostId, planeId: form.id };
    if (form.members.length === 0) {
      const exit = await createDraft({ hostId: form.hostId, id: form.id });
      if (Exit.isFailure(exit)) return problem(exit.cause, form.id);
      selectPlane(plane);
      setDialog({ kind: "launcher", ...plane });
      return undefined;
    }
    const exit = await createPlane({ hostId: form.hostId, args: createRequest(form) });
    if (Exit.isFailure(exit)) return problem(exit.cause, form.id);
    started.current.set(exit.value, { form, duplicateOf });
    setDialog(null);
    // The main area shows the create until it ends.
    selectPlane(plane);
    return undefined;
  };

  // On the selected plane's host, else the one the Sidebar shows, else the first ready one.
  const defaultHost =
    selected?.hostId ?? hosts.filter ?? hosts.hosts.find((h) => h.state === "ready")?.id ?? null;

  return {
    loadProjects,
    onCreate,
    openCreate: () => setDialog({ kind: "create", initial: emptyForm(defaultHost) }),
    // Branch and id start empty: a branch can't be checked out in two worktrees at once.
    openDuplicate: ({ hostId, planeId }: SelectedPlane) => {
      const data = daemons.get(hostId);
      const row =
        data?.planes?.kind === "listed"
          ? data.planes.model.planes.find((r) => r.id === planeId)
          : undefined;
      const members = row?.members.map((m) => m.member) ?? [];
      setDialog({ kind: "create", initial: emptyForm(hostId, members), duplicateOf: planeId });
    },
  };
}

interface Started {
  readonly form: CreateForm & { readonly hostId: string };
  readonly duplicateOf: string | undefined;
}

const problem = (cause: Cause.Cause<unknown>, id: string): CreateProblem => {
  const error = Cause.squash(cause);
  return error instanceof PlaneExists
    ? { kind: "id", message: `${id} already exists` }
    : { kind: "other", message: message(cause) };
};

// The error's own message, else the whole cause.
const message = (cause: Cause.Cause<unknown>): string => {
  const error = Cause.squash(cause);
  return error instanceof Error && error.message !== "" ? error.message : Cause.pretty(cause);
};
