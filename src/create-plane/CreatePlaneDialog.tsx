import {
  Button,
  Checkbox,
  DialogFooter,
  IconButton,
  Input,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@bitplane/ui";
import { LogView } from "@bitplane/ui/patterns";
import { open as openFolderPicker } from "@tauri-apps/plugin-dialog";
import { X } from "lucide-react";
import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import { StoreDialog } from "../dialogs/StoreDialog";
import {
  type BranchIntent,
  type CreateArgs,
  commands,
  type HostKey,
  type Member,
  type Project,
} from "../ipc";
import {
  allHosts,
  type HostState,
  hostId,
  hostKeyOf,
  hostLongLabel,
  hostState,
  planeName,
} from "../store/hosts";
import {
  type CreateFailure,
  closeDialog,
  createDraft,
  createPlane,
  useStore,
} from "../store/store";
import { allowsNoFetch, DEFAULT_BRANCH_INTENT } from "./branchIntent";
import { EnvelopeDetails } from "./CreateProgress";
import { idFromBranch, planeIdProblem } from "./planeId";

type Tab = "empty" | "projects";

/** Create plane (spec §5.3): an empty draft plane, or `bp create` from projects. */
export function CreatePlaneDialog({
  initial,
  failure,
  duplicateOf = null,
  host: initialHost = null,
}: {
  initial: CreateArgs | null;
  failure: CreateFailure | null;
  duplicateOf?: string | null;
  host?: HostKey | null;
}) {
  const [tab, setTab] = useState<Tab>(initial ? "projects" : "empty");
  const [host, setHost] = useState<HostKey | null>(initialHost);
  const title = duplicateOf === null ? "Create plane" : `Duplicate ${planeName(duplicateOf)}`;
  return (
    <StoreDialog title={title} wide>
      <HostPicker host={host} onPick={setHost} />
      {duplicateOf === null && (
        <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
          <TabsList className="mb-0">
            <TabsTrigger value="empty">Empty</TabsTrigger>
            <TabsTrigger value="projects">From projects</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {tab === "empty" ? (
        <EmptyForm host={host} />
      ) : (
        <ProjectsForm
          key={host ? hostId(host) : ""}
          host={host}
          initial={initial}
          failure={failure}
          duplicateOf={duplicateOf}
        />
      )}
    </StoreDialog>
  );
}

/** The required host a plane is created on; hosts in `error` can't be picked. */
function HostPicker({ host, onPick }: { host: HostKey | null; onPick: (host: HostKey) => void }) {
  const gateways = useStore((s) => s.gateways);
  const daemons = useStore((s) => s.daemons);
  const options = allHosts(gateways).map(({ host: listed }) => {
    const id = hostId(listed.key);
    return {
      id,
      label: hostLongLabel(gateways, listed.key),
      state: hostState({ gateways, daemons }, id),
    };
  });
  const current = host ? hostId(host) : "";
  const shown =
    options.some((option) => option.id === current) || !host
      ? options
      : [
          { id: current, label: `${host.host} · via ${host.gateway}`, state: "ready" as HostState },
          ...options,
        ];
  return (
    <Field label="Host" problem={host ? null : "Pick a host"}>
      {(inputId) => (
        <Select<string>
          value={current === "" ? null : current}
          items={shown.map((option) => ({ value: option.id, label: optionLabel(option) }))}
          onValueChange={(id) => {
            const picked = id ? hostKeyOf(id) : null;
            if (picked) onPick(picked);
          }}
        >
          <SelectTrigger id={inputId}>
            <SelectValue placeholder="Pick a host…" />
          </SelectTrigger>
          <SelectContent>
            {shown.map((option) => (
              <SelectItem key={option.id} value={option.id} disabled={!pickable(option.state)}>
                <SelectItemText>{optionLabel(option)}</SelectItemText>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

function optionLabel(option: { label: string; state: HostState }): string {
  return option.state === "ready" ? option.label : `${option.label} (${option.state})`;
}

function pickable(state: HostState): boolean {
  return state !== "error" && state !== "unreachable";
}

function EmptyForm({ host }: { host: HostKey | null }) {
  const existing = useExistingIds(host);
  const [id, setId] = useState("");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const problem = planeIdProblem(id, existing);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (problem || !host) return;
    setBusy(true);
    try {
      await createDraft(host, id);
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={FORM}>
      <p className="m-0 text-muted-foreground">
        Makes an empty folder in the planes directory and opens a session in it. Turn it into a
        plane later with <code className="font-mono">bp create --here</code>.
      </p>
      <Field label="Id" problem={touched || id ? problem : null}>
        {(inputId) => (
          <Input
            id={inputId}
            autoFocus
            className="font-mono"
            value={id}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => {
              setId(e.target.value);
              setError(null);
            }}
          />
        )}
      </Field>
      {error && <p className={ERROR}>{error}</p>}
      <DialogFooter>
        <Button onClick={closeDialog}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy || problem !== null || !host}>
          Create
        </Button>
      </DialogFooter>
    </form>
  );
}

interface ChosenMember {
  /** `@project` or a repo path. */
  spec: string;
  branch: string;
}

function ProjectsForm({
  host,
  initial,
  failure,
  duplicateOf,
}: {
  host: HostKey | null;
  initial: CreateArgs | null;
  failure: CreateFailure | null;
  duplicateOf: string | null;
}) {
  const existing = useExistingIds(host);
  const projects = useProjects(host);
  const [branch, setBranch] = useState(initial?.branch ?? "");
  const [members, setMembers] = useState<ChosenMember[]>(
    initial?.members.map((m) => ({ spec: m.spec, branch: m.branch ?? "" })) ?? [],
  );
  const [id, setId] = useState(initial?.id ?? "");
  const [idEdited, setIdEdited] = useState(Boolean(initial?.id));
  const [intent, setIntent] = useState<BranchIntent>(initial?.intent ?? DEFAULT_BRANCH_INTENT);
  const [noFetch, setNoFetch] = useState(initial?.noFetch ?? false);
  const [noScripts, setNoScripts] = useState(initial?.noScripts ?? false);
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const effectiveId = idEdited ? id : idFromBranch(branch);
  const idProblem = planeIdProblem(effectiveId, existing);
  const branchProblem = branch.trim() === "" ? "Enter a branch" : null;
  const membersProblem = members.length === 0 ? "Pick at least one project or path" : null;
  const invalid = idProblem ?? branchProblem ?? membersProblem;

  const chosen = new Set(members.map((m) => m.spec));
  const toggleProject = (project: Project) => {
    const spec = `@${project.name}`;
    setMembers((current) =>
      chosen.has(spec)
        ? current.filter((m) => m.spec !== spec)
        : [...current, { spec, branch: "" }],
    );
  };
  const addPath = async () => {
    const picked = await openFolderPicker({ directory: true, multiple: false });
    if (typeof picked === "string" && !chosen.has(picked)) {
      setMembers((current) => [...current, { spec: picked, branch: "" }]);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (invalid || !host) return;
    const args: CreateArgs = {
      id: effectiveId,
      branch: branch.trim(),
      members: members.map(
        (m): Member => ({ spec: m.spec, branch: m.branch.trim() === "" ? null : m.branch.trim() }),
      ),
      intent,
      noFetch: allowsNoFetch(intent) && noFetch,
      noScripts,
    };
    setBusy(true);
    try {
      await createPlane(host, args, duplicateOf);
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  };

  const visibleProjects =
    projects.kind === "loaded"
      ? projects.projects.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
      : [];

  return (
    <form onSubmit={submit} className={FORM}>
      {failure && <FailureDetails failure={failure} />}
      <Field label="Branch" problem={submitted ? branchProblem : null}>
        {(inputId) => (
          <Input
            id={inputId}
            autoFocus={!failure}
            className="font-mono"
            value={branch}
            placeholder="feat/login"
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => setBranch(e.target.value)}
          />
        )}
      </Field>

      <fieldset className={FIELDSET}>
        <legend className={LABEL}>Projects</legend>
        {members.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Members">
            {members.map((member) => (
              <li
                key={member.spec}
                className="flex items-center gap-2 rounded-md border bg-card py-0.5 pr-0.5 pl-2"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-sm" title={member.spec}>
                  {member.spec}
                </span>
                <Input
                  className="h-6 w-44 font-mono text-sm"
                  placeholder={branch || "branch"}
                  aria-label={`Branch for ${member.spec}`}
                  value={member.branch}
                  spellCheck={false}
                  onChange={(e) =>
                    setMembers((current) =>
                      current.map((m) =>
                        m.spec === member.spec ? { ...m, branch: e.target.value } : m,
                      ),
                    )
                  }
                />
                <IconButton
                  size="icon-xs"
                  label={`Remove ${member.spec}`}
                  onClick={() =>
                    setMembers((current) => current.filter((m) => m.spec !== member.spec))
                  }
                >
                  <X />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <Input
          placeholder="Search projects…"
          aria-label="Search projects"
          value={search}
          spellCheck={false}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="flex max-h-40 min-h-16 flex-col gap-1 overflow-auto rounded-md border px-2 py-1.5">
          {projects.kind === "loading" && (
            <p className="m-0 text-muted-foreground">Loading projects…</p>
          )}
          {projects.kind === "failed" && <p className={ERROR}>{projects.error}</p>}
          {projects.kind === "loaded" && visibleProjects.length === 0 && (
            <p className="m-0 text-muted-foreground">No projects match</p>
          )}
          {visibleProjects.map((project) => (
            <label
              key={project.name}
              className={CHECK}
              title={project.sourceRepoPresent ? undefined : "Its source repo is missing"}
            >
              <Checkbox
                disabled={!project.sourceRepoPresent}
                checked={chosen.has(`@${project.name}`)}
                onCheckedChange={() => toggleProject(project)}
              />
              {project.name}
            </label>
          ))}
        </div>
        <Button size="sm" className="self-start" onClick={() => void addPath()}>
          Add path…
        </Button>
        {submitted && membersProblem && <p className={ERROR}>{membersProblem}</p>}
      </fieldset>

      <Field label="Id" problem={submitted || idEdited || branch ? idProblem : null}>
        {(inputId) => (
          <Input
            id={inputId}
            className="font-mono"
            value={effectiveId}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => {
              setIdEdited(true);
              setId(e.target.value);
            }}
          />
        )}
      </Field>

      <fieldset className={FIELDSET}>
        <legend className={LABEL}>Branch</legend>
        <RadioGroup value={intent} onValueChange={(value) => setIntent(value as BranchIntent)}>
          {(
            [
              ["resolve", "Auto", "Check it out if it exists, else create it"],
              ["require_new", "New", "--new-branch"],
              ["require_existing", "Existing", "--existing-branch"],
            ] as const
          ).map(([value, label, title]) => (
            <label key={value} title={title} className={CHECK}>
              <RadioGroupItem value={value} />
              {label}
            </label>
          ))}
        </RadioGroup>
      </fieldset>

      <details>
        <summary className="cursor-pointer text-muted-foreground select-none">Advanced</summary>
        <div className="flex flex-col gap-1.5 pt-2 pl-3">
          <label
            className={CHECK}
            title={allowsNoFetch(intent) ? undefined : "Needs New or Existing"}
          >
            <Checkbox
              disabled={!allowsNoFetch(intent)}
              checked={allowsNoFetch(intent) && noFetch}
              onCheckedChange={setNoFetch}
            />
            Skip fetch
          </label>
          <label className={CHECK}>
            <Checkbox checked={noScripts} onCheckedChange={setNoScripts} />
            Skip post-create scripts
          </label>
        </div>
      </details>

      {error && <p className={ERROR}>{error}</p>}
      <DialogFooter>
        <Button onClick={closeDialog}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {failure?.retryable ? "Retry" : "Create plane"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function FailureDetails({ failure }: { failure: CreateFailure }) {
  const hint =
    failure.envelope?.error === "fetch_failed"
      ? "git can't ask for credentials here. Set up an ssh-agent or a credential helper, then retry."
      : null;
  return (
    <div className="flex flex-col gap-2">
      <EnvelopeDetails envelope={failure.envelope} boxed />
      {hint && <p className="m-0 text-muted-foreground">{hint}</p>}
      {failure.log && <LogView text={failure.log} className="max-h-40 flex-none" />}
    </div>
  );
}

function Field({
  label,
  problem,
  children,
}: {
  label: string;
  problem: string | null;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label className={LABEL} htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {problem && <span className={ERROR}>{problem}</span>}
    </div>
  );
}

const FORM = "flex flex-col gap-3";
const FIELDSET = "m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0";
const LABEL = "p-0 text-sm font-semibold text-muted-foreground";
const ERROR = "m-0 text-sm text-destructive";
const CHECK = "flex items-center gap-1.5";

/** Every folder name in the host's planes directory, as far as the sidebar knows. */
function useExistingIds(host: HostKey | null): string[] {
  const rows = useStore((s) => s.planes.planes);
  const id = host ? hostId(host) : null;
  return useMemo(
    () => rows.filter((p) => id === null || hostId(p.host) === id).map((p) => p.name),
    [rows, id],
  );
}

type ProjectsState =
  | { kind: "loading" }
  | { kind: "loaded"; projects: Project[] }
  | { kind: "failed"; error: string };

function useProjects(host: HostKey | null): ProjectsState {
  const [state, setState] = useState<ProjectsState>({ kind: "loading" });
  useEffect(() => {
    if (!host) return;
    let alive = true;
    commands.projectList(host).then(
      (projects) => alive && setState({ kind: "loaded", projects }),
      (error) => alive && setState({ kind: "failed", error: String(error) }),
    );
    return () => {
      alive = false;
    };
  }, [host]);
  return state;
}
