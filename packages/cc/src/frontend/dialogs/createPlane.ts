import type { Project } from "@bitplane/protocol/schema";
import type { PickerProject } from "@bitplane/ui/patterns";
import type { Envelope } from "../shell/mainView";

/** What the Create plane dialog holds; it reopens with it when bp creates nothing. */
export interface CreateForm {
  readonly hostId: string | null;
  readonly id: string;
  /** The branch every member checks out; null while it follows the id. */
  readonly branch: string | null;
  /** `@project` or a repo path, as `bp create` takes them; none makes an empty draft plane. */
  readonly members: readonly string[];
  readonly intent: BranchIntent;
  readonly noFetch: boolean;
  readonly noScripts: boolean;
}

export type BranchIntent = "resolve" | "require_new" | "require_existing";

export const INTENTS: readonly { value: BranchIntent; label: string; title: string }[] = [
  { value: "resolve", label: "Auto", title: "Check it out if it exists, else create it" },
  { value: "require_new", label: "New", title: "--new-branch" },
  { value: "require_existing", label: "Existing", title: "--existing-branch" },
];

export const emptyForm = (hostId: string | null, members: readonly string[] = []): CreateForm => ({
  hostId,
  id: "",
  branch: null,
  members,
  intent: "resolve",
  noFetch: false,
  noScripts: false,
});

/** Why bp created nothing, as the reopened dialog shows it. */
export interface CreateFailure {
  readonly envelope: Envelope | undefined;
  /** bp's log, for a create it aborted. */
  readonly log: string | undefined;
  /** bp timed out on its lock, so the same create may well work now. */
  readonly retryable: boolean;
}

export function createFailure(
  envelope: Envelope | undefined,
  log: string | undefined,
): CreateFailure {
  return {
    envelope,
    log: envelope?.error === "create_aborted" ? log : undefined,
    retryable: envelope?.error === "lock_timeout",
  };
}

/** bp's id rule: lowercase alphanumerics plus `.`, `_` and `-`, not starting with punctuation. */
const PLANE_ID = /^[a-z0-9][a-z0-9._-]*$/;
const MAX_LENGTH = 64;

/** Why `id` can't be used, or `null` when it can. */
export function planeIdProblem(id: string, existingIds: Iterable<string>): string | null {
  if (id === "") return "Enter an id";
  if (!PLANE_ID.test(id)) {
    return "Use lowercase letters, digits, '.', '_' and '-', starting with a letter or digit";
  }
  if (id.length > MAX_LENGTH) return `At most ${MAX_LENGTH} characters`;
  if (id.startsWith("bp-")) return "Ids starting with 'bp-' are reserved";
  for (const existing of existingIds) {
    if (existing === id) return `${id} already exists`;
  }
  return null;
}

export const branchOf = (form: CreateForm) => form.branch ?? form.id;

/** bp refuses `--no-fetch` unless the branch is required new or existing. */
export const allowsNoFetch = (intent: BranchIntent) => intent !== "resolve";

/** bp's `PlaneCreateRequest` for the form. */
export function createRequest(form: CreateForm) {
  return {
    members: [...form.members],
    branch: branchOf(form).trim(),
    id: form.id,
    here: null,
    intent: form.intent,
    fetch: !(form.noFetch && allowsNoFetch(form.intent)),
    run_scripts: !form.noScripts,
  };
}

/** The host's projects as the picker lists them. */
export const pickerProjects = (projects: readonly Project[]): PickerProject[] =>
  projects.map((p) => ({ spec: `@${p.name}`, missing: !p.sourceRepoPresent }));

/** The picked projects the host doesn't have; a path stays, as bp resolves it there. */
export function missingProjects(
  members: readonly string[],
  projects: readonly Project[],
): string[] {
  const listed = new Set(projects.map((p) => `@${p.name}`));
  return members.filter((m) => m.startsWith("@") && !listed.has(m));
}
