import type { Project } from "@bitplane/protocol/schema";
import {
  Button,
  Checkbox,
  cn,
  DialogFooter,
  Input,
  Kbd,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from "@bitplane/ui";
import {
  FailureEnvelope,
  type HostState,
  LogView,
  ProjectPicker,
  splitSpec,
} from "@bitplane/ui/patterns";
import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import type { Platform } from "../keymap";
import {
  allowsNoFetch,
  type BranchIntent,
  branchOf,
  type CreateFailure,
  type CreateForm,
  INTENTS,
  missingProjects,
  pickerProjects,
  planeIdProblem,
} from "./createPlane";
import { ModalDialog } from "./ModalDialog";

export type ProjectsResult =
  | { readonly kind: "loaded"; readonly projects: readonly Project[] }
  | { readonly kind: "failed"; readonly error: string };

/** What went wrong with a submit: the id is taken, or something else, said as is. */
export type CreateProblem = { readonly kind: "id" | "other"; readonly message: string };

export interface CreateHost {
  readonly id: string;
  readonly state: HostState;
}

/**
 * Create plane: a host, an id, the branch that follows it and the projects to add as
 * members; no projects makes an empty draft plane. `duplicateOf` titles it for a plane it copies.
 */
export function CreatePlaneDialog({
  initial,
  failure,
  duplicateOf,
  hosts,
  planeIds,
  platform,
  loadProjects,
  pickFolder,
  onCreate,
  onClose,
}: {
  initial: CreateForm;
  failure?: CreateFailure;
  duplicateOf?: string;
  hosts: readonly CreateHost[];
  /** The ids already in each host's planes directory. */
  planeIds: (hostId: string) => readonly string[];
  platform: Platform;
  loadProjects: (hostId: string) => Promise<ProjectsResult>;
  /** The desktop shell's folder picker; `null` when cancelled. Without it, the search is the path. */
  pickFolder?: () => Promise<string | null>;
  /** Resolves once the create started, or with why not. */
  onCreate: (form: CreateForm & { readonly hostId: string }) => Promise<CreateProblem | undefined>;
  onClose: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [query, setQuery] = useState("");
  const [projects, setProjects] = useState<ProjectsResult>();
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CreateProblem>();
  const update = (change: Partial<CreateForm>) => {
    setForm((current) => ({ ...current, ...change }));
    setProblem(undefined);
  };

  const { hostId } = form;
  useEffect(() => {
    if (hostId === null) return;
    let alive = true;
    setProjects(undefined);
    loadProjects(hostId).then((result) => alive && setProjects(result));
    return () => {
      alive = false;
    };
  }, [hostId, loadProjects]);

  // A host without some of the picked projects drops them, and says which.
  const dropped =
    projects?.kind === "loaded" ? missingProjects(form.members, projects.projects) : [];
  const members = form.members.filter((m) => !dropped.includes(m));
  const empty = members.length === 0;
  const idProblem =
    planeIdProblem(form.id, hostId === null ? [] : planeIds(hostId)) ??
    (problem?.kind === "id" ? problem.message : null);
  const branch = branchOf(form);
  const branchProblem = !empty && branch.trim() === "" ? "Enter a branch" : null;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setSubmitted(true);
    if (hostId === null || idProblem !== null || branchProblem !== null || busy) return;
    setBusy(true);
    const result = await onCreate({ ...form, hostId, members });
    setBusy(false);
    setProblem(result);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !(platform === "mac" ? e.metaKey : e.ctrlKey)) return;
    e.preventDefault();
    void submit();
  };
  const toggle = (spec: string) =>
    update({
      members: members.includes(spec) ? members.filter((m) => m !== spec) : [...members, spec],
    });

  return (
    <ModalDialog
      title={duplicateOf === undefined ? "Create plane" : `Duplicate ${duplicateOf}`}
      wide
      onClose={onClose}
    >
      <form className="flex flex-col gap-3" onSubmit={submit} onKeyDown={onKeyDown}>
        {failure && <FailureDetails failure={failure} />}
        <Field label="Host">
          <Select<string>
            value={hostId}
            items={hosts.map((h) => ({ value: h.id, label: h.id }))}
            onValueChange={(id) => id !== null && update({ hostId: id })}
          >
            <SelectTrigger aria-label="Host" aria-invalid={hostId === null}>
              <SelectValue placeholder="Pick a host…" />
            </SelectTrigger>
            <SelectContent>
              {hosts.map((h) => (
                <SelectItem key={h.id} value={h.id} disabled={!pickable(h.state)}>
                  <SelectItemText>{h.id}</SelectItemText>
                  {h.state !== "ready" && <span className="text-xs">{h.state}</span>}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {hostId === null && <span className={ERROR}>Pick a host</span>}
        </Field>
        <Field label="Id">
          <Input
            aria-label="Id"
            autoFocus={!failure}
            value={form.id}
            placeholder="login-redesign"
            aria-invalid={(form.id !== "" || submitted) && idProblem !== null ? true : undefined}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => update({ id: e.target.value })}
            className="font-mono"
          />
          {(form.id !== "" || submitted) && idProblem && <span className={ERROR}>{idProblem}</span>}
        </Field>
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline gap-2">
            <span className={LABEL}>Branch</span>
            {form.branch !== null && !empty && (
              <Button variant="link" className="text-sm" onClick={() => update({ branch: null })}>
                reset
              </Button>
            )}
          </div>
          <Input
            aria-label="Branch"
            value={empty ? "" : branch}
            placeholder={empty ? "Add a project to set a branch" : "branch"}
            disabled={empty}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => update({ branch: e.target.value })}
            className={cn("font-mono", form.branch === null && "text-muted-foreground")}
          />
          {submitted && branchProblem && <span className={ERROR}>{branchProblem}</span>}
        </div>
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className={`p-0 pb-1 ${LABEL}`}>Projects</legend>
          {projects?.kind === "loaded" ? (
            <ProjectPicker
              projects={pickerProjects(projects.projects)}
              picked={members}
              query={query}
              onQueryChange={setQuery}
              onToggle={toggle}
              onAddPath={() => {
                const add = (picked: string | null) => {
                  const path = picked?.trim();
                  if (!path || members.includes(path)) return;
                  update({ members: [...members, path] });
                  setQuery("");
                };
                if (pickFolder) void pickFolder().then(add);
                else add(query);
              }}
            />
          ) : projects?.kind === "failed" ? (
            <p role="alert" className={ERROR}>
              Couldn't list the projects: {projects.error}
            </p>
          ) : (
            hostId !== null && (
              <p role="status" className="m-0 text-faint-foreground">
                Loading projects…
              </p>
            )
          )}
          {dropped.length > 0 && (
            <p role="status" className="m-0 text-sm text-warning">
              Not on {hostId}, so dropped: {dropped.map((d) => splitSpec(d).leaf).join(", ")}
            </p>
          )}
        </fieldset>
        <details className="flex flex-col gap-1.5">
          <summary className="cursor-pointer text-muted-foreground">Advanced</summary>
          <div className="mt-1.5 flex flex-col gap-2">
            <RadioGroup
              value={form.intent}
              aria-label="Branch intent"
              onValueChange={(intent) => update({ intent: intent as BranchIntent })}
            >
              {INTENTS.map(({ value, label, title }) => (
                <label key={value} title={title} className={CHECK}>
                  <RadioGroupItem value={value} />
                  {label}
                </label>
              ))}
            </RadioGroup>
            <label
              title={allowsNoFetch(form.intent) ? undefined : "Needs New or Existing"}
              className={cn(CHECK, !allowsNoFetch(form.intent) && "text-faint-foreground")}
            >
              <Checkbox
                disabled={!allowsNoFetch(form.intent)}
                checked={allowsNoFetch(form.intent) && form.noFetch}
                onCheckedChange={(noFetch) => update({ noFetch })}
              />
              Skip fetch
            </label>
            <label className={CHECK}>
              <Checkbox
                checked={form.noScripts}
                onCheckedChange={(noScripts) => update({ noScripts })}
              />
              Skip post-create scripts
            </label>
          </div>
        </details>
        {problem?.kind === "other" && (
          <p role="alert" className={ERROR}>
            {problem.message}
          </p>
        )}
        <DialogFooter>
          <span className="mr-auto flex items-center gap-1 text-sm text-faint-foreground">
            <Kbd>{platform === "mac" ? "⌘" : "Ctrl"}</Kbd>
            <Kbd>↩</Kbd>
            to create
          </span>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {failure?.retryable ? "Retry" : empty ? "Create empty plane" : "Create plane"}
          </Button>
        </DialogFooter>
      </form>
    </ModalDialog>
  );
}

/** bp's envelope, with a hint for a fetch git couldn't authenticate, and its log. */
function FailureDetails({ failure }: { failure: CreateFailure }) {
  const { envelope, log } = failure;
  const hint =
    envelope?.error === "fetch_failed" &&
    "git can't ask for credentials here. Set up an ssh-agent or a credential helper, then retry.";
  return (
    <FailureEnvelope
      boxed
      message={envelope?.message ?? "bp created nothing"}
      remedy={envelope?.remedy ?? undefined}
      details={(envelope?.problems ?? []).map((problem) => (
        <>
          {problem.subject && <strong>{problem.subject}: </strong>}
          {problem.message}
        </>
      ))}
    >
      {hint && <p className="m-0 text-muted-foreground">{hint}</p>}
      {log && <LogView text={log} className="h-30 flex-none" />}
    </FailureEnvelope>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className={LABEL}>{label}</span>
      {children}
    </div>
  );
}

const pickable = (state: HostState) => state !== "error" && state !== "unreachable";

const LABEL = "text-xs font-bold tracking-wider text-muted-foreground uppercase";
const ERROR = "m-0 text-sm text-destructive";
const CHECK = "flex items-center gap-1.5";
