import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { cn } from "#lib/cn";
import {
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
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
} from "../index";
import {
  type CommandGroup,
  CommandPalette,
  FailureEnvelope,
  type FilterGateway,
  KindIcon,
  LogView,
  PlaneBadges,
  ProjectPicker,
  StatusDot,
  splitSpec,
} from "../patterns";
import {
  BRANCH_PREFIX,
  CREATE_LOG,
  GATEWAYS,
  HOSTS,
  PLANES,
  POST_CREATE_LOG,
  PROJECTS,
  UNREACHABLE_GATEWAY,
} from "../patterns/fixtures";
import { AppShell, WindowFrame } from "./shell";
import { CLAUDE, FakeTerminal } from "./stand-ins/FakeTerminal";

const meta: Meta = {
  title: "Screens/Dialogs",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const Palette: StoryObj = {
  name: "Palette (⌘P)",
  render: () => (
    <WithDialog>
      <CommandPalette
        open
        label="Switch to plane"
        placeholder="Switch to plane…"
        onPick={noop}
        groups={PALETTE_GROUPS}
      />
    </WithDialog>
  ),
};

export const Launcher: StoryObj = {
  name: "Launcher (⌘T)",
  render: () => (
    <WithDialog>
      <CommandPalette
        open
        label="Start in bitplane-cc-refactor"
        placeholder="Start in bitplane-cc-refactor…"
        onPick={noop}
        groups={LAUNCHER_GROUPS}
      />
    </WithDialog>
  ),
};

export const CreateEmpty: StoryObj = {
  name: "Create plane",
  render: () => <CreateDialog />,
};

export const CreateProjects: StoryObj = {
  name: "Create plane: projects picked",
  render: () => (
    <CreateDialog id="login-redesign" picked={["@bp/bitplane-cc", "@bp/bitplane-sessiond"]} />
  ),
};

export const CreateSearching: StoryObj = {
  name: "Create plane: searching",
  render: () => <CreateDialog id="deprecate-lib" picked={["@sos/services/core"]} query="dev" />,
};

export const CreateNoMatch: StoryObj = {
  name: "Create plane: no matching projects",
  render: () => <CreateDialog id="kiosk" query="kiosk" />,
};

export const CreateInvalid: StoryObj = {
  name: "Create plane: id taken, no host",
  render: () => (
    <CreateDialog
      host={null}
      id="bitplane-cc-refactor"
      idProblem="bitplane-cc-refactor already exists"
      picked={["@bp/bitplane-cc"]}
    />
  ),
};

export const CreateFailure: StoryObj = {
  name: "Create plane: failure",
  render: () => (
    <CreateDialog
      id="login-redesign"
      picked={["@bp/bitplane-cc", "@bp/bitplane-sessiond"]}
      failed
    />
  ),
};

export const CreateAdvanced: StoryObj = {
  name: "Create plane: Advanced open",
  render: () => <CreateDialog id="login-redesign" picked={["@bp/bitplane-cc"]} advanced />,
};

export const CreateHostChanged: StoryObj = {
  name: "Create plane: host changed",
  render: () => (
    <CreateDialog
      host="build"
      id="train-embeddings"
      picked={["@bp/bitplane-cc"]}
      dropped={["@sos/services/device-provisioning-authority"]}
    />
  ),
};

export const Duplicate: StoryObj = {
  name: "Duplicate plane",
  render: () => (
    <CreateDialog
      title="Duplicate bitplane-git-graph"
      picked={["@bp/bitplane-cc", "@bp/bitplane-cli"]}
    />
  ),
};

export const PostCreateLog: StoryObj = {
  name: "Post-create log",
  render: () => (
    <WithDialog>
      <Modal
        title="Post-create log for bitplane-cc-refactor"
        label="bp create bitplane-cc-refactor log"
        wide
      >
        <LogView text={POST_CREATE_LOG} className="h-75 flex-none" />
        <DialogFooter>
          <Button>Close</Button>
        </DialogFooter>
      </Modal>
    </WithDialog>
  ),
};

export const CloseSession: StoryObj = {
  name: "Close session?",
  render: () => (
    <WithDialog>
      <Modal title="Close session?">
        <DialogDescription>
          <code className="font-mono">pnpm</code> is still running.
        </DialogDescription>
        <DialogFooter>
          <Button>Cancel</Button>
          <Button variant="primary">Close</Button>
        </DialogFooter>
      </Modal>
    </WithDialog>
  ),
};

export const DaemonInfo: StoryObj = {
  name: "Session daemon info",
  render: () => (
    <WithDialog>
      <Modal title="Session daemon" wide>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {DAEMON_INFO.map(({ label, value }) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="m-0 truncate font-mono select-text">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 text-muted-foreground">Status</p>
        <LogView text={DAEMON_STATUS} className="max-h-30 flex-none" />
        <p className="m-0 text-muted-foreground">Last hello reply</p>
        <LogView text={DAEMON_HELLO} className="max-h-30 flex-none" />
        <p className="m-0 text-muted-foreground">Last gateway.hello reply</p>
        <LogView text={GATEWAY_HELLO} className="max-h-30 flex-none" />
        <DialogFooter>
          <Button>Close</Button>
        </DialogFooter>
      </Modal>
    </WithDialog>
  ),
};

export const ConfirmUpdate: StoryObj = {
  name: "Update restarts N sessions",
  render: () => (
    <WithDialog>
      <RestartDialog update />
    </WithDialog>
  ),
};

export const ConfirmRestart: StoryObj = {
  name: "Restart the session daemon?",
  render: () => (
    <WithDialog>
      <RestartDialog />
    </WithDialog>
  ),
};

export const Gateways: StoryObj = {
  name: "Gateways",
  render: () => (
    <WithDialog>
      <GatewaysDialog gateways={GATEWAYS} />
    </WithDialog>
  ),
};

export const GatewaysFailed: StoryObj = {
  name: "Gateways: unreachable, add failed",
  render: () => (
    <WithDialog>
      <GatewaysDialog
        gateways={[...GATEWAYS, UNREACHABLE_GATEWAY]}
        url="build.lan"
        addError="relative URL without a base"
      />
    </WithDialog>
  ),
};

/** The window behind a dialog: a plane with a busy Claude session. */
function WithDialog({ children }: { children: ReactNode }) {
  return (
    <AppShell activeTab="s2" overlay={children}>
      <FakeTerminal lines={CLAUDE} />
    </AppShell>
  );
}

function Modal({
  title,
  label = title,
  wide = false,
  children,
}: {
  title: string;
  label?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog open>
      <DialogContent size={wide ? "wide" : "default"} aria-label={label}>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          {children}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

/** Create plane: host, id, the branch that follows it, projects; no projects makes an empty plane. */
function CreateDialog({
  title = "Create plane",
  host = "mac",
  id: initialId = "",
  picked: initialPicked = [],
  query: initialQuery = "",
  idProblem,
  dropped,
  advanced = false,
  failed = false,
}: {
  title?: string;
  host?: string | null;
  id?: string;
  picked?: string[];
  query?: string;
  idProblem?: string;
  dropped?: string[];
  advanced?: boolean;
  failed?: boolean;
}) {
  const [id, setId] = useState(initialId);
  const [editedBranch, setEditedBranch] = useState<string | null>(null);
  const [picked, setPicked] = useState(initialPicked);
  const [query, setQuery] = useState(initialQuery);
  const empty = picked.length === 0;
  const branch = editedBranch ?? (id ? `${BRANCH_PREFIX}${id}` : "");
  const hostLabel = HOSTS.find((h) => h.id === host)?.label;

  return (
    <WithDialog>
      <Modal title={title} wide>
        <div className="flex flex-col gap-3">
          {failed && (
            <FailureEnvelope
              boxed
              message="Couldn't fetch @bp/bitplane-sessiond"
              details={["git fetch origin: git@github.com: Permission denied (publickey)."]}
            >
              <p className="m-0 text-muted-foreground">
                git can't ask for credentials here. Set up an ssh-agent or a credential helper, then
                retry.
              </p>
              <LogView text={CREATE_LOG} className="h-30 flex-none" />
            </FailureEnvelope>
          )}
          <HostPicker host={host} />
          <Field label="Id">
            <Input
              aria-label="Id"
              autoFocus
              value={id}
              placeholder="login-redesign"
              aria-invalid={Boolean(idProblem) || undefined}
              spellCheck={false}
              onChange={(e) => setId(e.target.value)}
              className="font-mono"
            />
            {idProblem && <span className="text-sm text-destructive">{idProblem}</span>}
          </Field>
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline gap-2">
              <span className={LABEL}>Branch</span>
              {editedBranch !== null && !empty && (
                <Button variant="link" className="text-sm" onClick={() => setEditedBranch(null)}>
                  reset
                </Button>
              )}
            </div>
            <Input
              aria-label="Branch"
              value={empty ? "" : branch}
              placeholder={empty ? "Pick a project to make worktrees" : `${BRANCH_PREFIX}…`}
              disabled={empty}
              spellCheck={false}
              onChange={(e) => setEditedBranch(e.target.value)}
              className={cn("font-mono", editedBranch === null && "text-muted-foreground")}
            />
          </div>
          <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
            <Legend>Projects</Legend>
            <ProjectPicker
              projects={PROJECTS}
              picked={picked}
              query={query}
              onQueryChange={setQuery}
              onToggle={(spec) =>
                setPicked((current) =>
                  current.includes(spec) ? current.filter((s) => s !== spec) : [...current, spec],
                )
              }
            />
            {dropped && dropped.length > 0 && (
              <p role="status" className="m-0 text-sm text-warning">
                Not on {hostLabel}, so dropped: {dropped.map((d) => splitSpec(d).leaf).join(", ")}
              </p>
            )}
          </fieldset>
          <details open={advanced} className="flex flex-col gap-1.5">
            <summary className="cursor-pointer text-muted-foreground">Advanced</summary>
            <div className="mt-1.5 flex flex-col gap-2">
              <RadioGroup defaultValue="resolve" aria-label="Branch intent">
                {INTENTS.map(({ value, label, title: hint }) => (
                  <label key={value} title={hint} className="flex items-center gap-1.5">
                    <RadioGroupItem value={value} />
                    {label}
                  </label>
                ))}
              </RadioGroup>
              <label
                title="Needs New or Existing"
                className="flex items-center gap-1.5 text-faint-foreground"
              >
                <Checkbox disabled />
                Skip fetch
              </label>
              <label className="flex items-center gap-1.5">
                <Checkbox />
                Skip post-create scripts
              </label>
            </div>
          </details>
          <DialogFooter>
            <span className="mr-auto flex items-center gap-1 text-sm text-faint-foreground">
              <Kbd>⌘</Kbd>
              <Kbd>↩</Kbd>
              to create
            </span>
            <Button>Cancel</Button>
            <Button variant="primary">
              {failed ? "Retry" : empty ? "Create empty plane" : "Create plane"}
            </Button>
          </DialogFooter>
        </div>
      </Modal>
    </WithDialog>
  );
}

/** The required host a plane is created on; hosts in error can't be picked. */
function HostPicker({ host }: { host: string | null }) {
  const hosts = [...GATEWAYS.flatMap((g) => g.hosts)].map((h) =>
    h.id === "gpu-1" ? { ...h, state: "error" as const } : h,
  );
  return (
    <Field label="Host">
      <Select<string>
        defaultValue={host}
        items={hosts.map((h) => ({ value: h.id, label: h.title }))}
      >
        <SelectTrigger aria-label="Host" aria-invalid={!host}>
          <SelectValue placeholder="Pick a host…" />
        </SelectTrigger>
        <SelectContent>
          {hosts.map((h) => (
            <SelectItem key={h.id} value={h.id} disabled={h.state === "error"}>
              <SelectItemText>{h.title}</SelectItemText>
              {h.state !== "ready" && <span className="text-xs">{h.state}</span>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!host && <span className="text-sm text-destructive">Pick a host</span>}
    </Field>
  );
}

/** Restarting a host's daemon, or updating it to the gateway's newer one. */
function RestartDialog({ update = false }: { update?: boolean }) {
  const count = `${RUNNING.length} sessions`;
  const title = update ? `Update restarts ${count}` : "Restart the session daemon?";
  return (
    <Modal title={title}>
      <DialogDescription>
        Every session's processes end. Sessions come back as fresh shells in their planes, and
        agents resume their conversations.
      </DialogDescription>
      <ul
        aria-label="Running sessions"
        className="m-0 flex max-h-40 list-none flex-col overflow-auto rounded-md border p-0 text-sm"
      >
        {RUNNING.map(({ title, plane, busy }) => (
          <li
            key={`${plane}-${title}`}
            className="flex items-center gap-2 border-b px-3 py-1 last:border-b-0"
          >
            <span className="truncate">{title}</span>
            <span className="truncate text-muted-foreground">{plane}</span>
            {busy && (
              <span className="ml-auto shrink-0 font-mono text-xs text-warning">{busy}</span>
            )}
          </li>
        ))}
      </ul>
      {!update && (
        <p className="m-0 text-sm text-warning">
          1 unsaved change won't be applied: save them first, or they stay in the draft.
        </p>
      )}
      <DialogFooter>
        <Button>Cancel</Button>
        <Button variant="primary">{update ? "Update" : `Restart ${count}`}</Button>
      </DialogFooter>
    </Modal>
  );
}

/** The gateways cc connects to: its own, always listed, and the ones the user added. */
function GatewaysDialog({
  gateways,
  url = "",
  addError,
}: {
  gateways: FilterGateway[];
  url?: string;
  addError?: string;
}) {
  return (
    <Modal title="Gateways" wide>
      <ul aria-label="Gateways" className="m-0 flex list-none flex-col gap-1.5 p-0">
        {gateways.map((gateway, i) => (
          <li key={gateway.url} aria-label={gateway.name} className="rounded-lg border px-2.5 py-2">
            <div className="flex items-center gap-2">
              <StatusDot
                state={
                  gateway.status === "connected"
                    ? "ready"
                    : gateway.status === "failed"
                      ? "unreachable"
                      : "connecting"
                }
              />
              <Input
                aria-label={`Name of ${gateway.url}`}
                defaultValue={gateway.name}
                className="w-35 font-semibold"
              />
              <span className="min-w-0 flex-1 truncate font-mono text-sm text-muted-foreground">
                {gateway.url}
              </span>
              {i === 0 ? (
                <span
                  className="text-sm text-faint-foreground"
                  title="cc starts this gateway itself"
                >
                  this computer
                </span>
              ) : (
                <Button size="sm">Remove</Button>
              )}
            </div>
            <div className="mt-1 ml-4 text-sm text-muted-foreground">
              {gateway.status === "connected" &&
                `bpg-server 0.10.0 · ${gateway.hosts.length} ${gateway.hosts.length === 1 ? "host" : "hosts"}`}
              {gateway.status === "connecting" && "Connecting…"}
              {gateway.status === "failed" && (
                <span className="text-destructive">
                  error sending request for url ({gateway.url}/hello){" "}
                  <Button variant="link" className="text-current underline">
                    Retry
                  </Button>
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <form aria-label="Add a gateway" className="flex gap-1.5">
        <Input
          aria-label="Gateway URL"
          placeholder="http://server:7420"
          defaultValue={url}
          className="flex-1 font-mono"
        />
        <Input aria-label="Gateway name" placeholder="Name" className="w-35" />
        <Button disabled={url === ""}>Add</Button>
      </form>
      {addError && <p className="m-0 text-sm text-destructive">{addError}</p>}
      <p className="m-0 text-sm text-faint-foreground">
        Hosts come from each gateway's <code className="font-mono">config.toml</code>, read when the
        gateway starts. This computer's is{" "}
        <code className="font-mono">~/.config/bitplane/gateway/config.toml</code>{" "}
        <Button variant="link" className="text-current underline">
          Reveal
        </Button>
      </p>
      <DialogFooter>
        <Button>Close</Button>
      </DialogFooter>
    </Modal>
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

function Legend({ children }: { children: ReactNode }) {
  return <legend className={`p-0 pb-1 ${LABEL}`}>{children}</legend>;
}

const PALETTE_GROUPS: CommandGroup[] = [
  {
    id: "planes",
    items: PLANES.map((plane) => ({
      id: plane.id,
      label: plane.id,
      detail: (
        <PlaneBadges kind={plane.kind} findings={plane.findings} sessionCount={plane.tabs.length} />
      ),
    })),
  },
  {
    id: "resume",
    label: "Resume",
    items: [
      {
        id: "r1",
        label: "Resume agent session Review MR in bitplane-git-graph",
        icon: <KindIcon kind="claude" />,
      },
      {
        id: "r2",
        label: "Resume agent session Fix login in fix-login",
        icon: <KindIcon kind="claude" />,
      },
    ],
  },
];

const LAUNCHER_GROUPS: CommandGroup[] = [
  {
    id: "kinds",
    items: [
      { id: "terminal", label: "Terminal", icon: <KindIcon kind={null} /> },
      { id: "claude", label: "Claude", icon: <KindIcon kind="claude" /> },
      {
        id: "codex",
        label: "codex",
        icon: <KindIcon kind="codex" />,
        disabled: true,
        reason: "codex isn't on PATH",
      },
    ],
  },
  {
    id: "resume",
    label: "Resume",
    items: [
      { id: "r1", label: "Resume Review MR", icon: <KindIcon kind="claude" /> },
      { id: "r2", label: "Resume Refactor theme", icon: <KindIcon kind="claude" /> },
    ],
  },
];

const INTENTS = [
  { value: "resolve", label: "Auto", title: "Check it out if it exists, else create it" },
  { value: "require_new", label: "New", title: "--new-branch" },
  { value: "require_existing", label: "Existing", title: "--existing-branch" },
];

const DAEMON_INFO = [
  { label: "Gateway", value: "http://127.0.0.1:7420" },
  { label: "Process id", value: "48213" },
  { label: "Executable", value: "/Applications/cc.app/Contents/MacOS/bitplane-sessiond" },
  { label: "Bundled gateway", value: "0.10.0 (3706125)" },
  { label: "Socket", value: "~/Library/Caches/bitplane/sessiond.sock" },
  { label: "Log", value: "~/Library/Logs/bitplane/sessiond.log" },
];

const DAEMON_STATUS = `{
  "kind": "connected",
  "version": "0.9.2",
  "uptimeSecs": 11520
}`;

const DAEMON_HELLO = `{"protocol":3,"daemon":"0.9.2","sessions":6,"modules":["plane","git"]}`;

const GATEWAY_HELLO = `{"server":"bpg-server","version":"0.10.0","daemonVersion":"0.10.0","hosts":["local"]}`;

const RUNNING = [
  { title: "zsh", plane: "bitplane-cc-refactor", busy: "pnpm dev" },
  { title: "Refactor theme", plane: "bitplane-cc-refactor", busy: "Claude is working" },
  { title: "Review MR", plane: "bitplane-cc-refactor" },
  { title: "zsh", plane: "bitplane-git-graph" },
  { title: "Fix login", plane: "fix-login" },
];

function noop() {}

const LABEL = "text-xs font-bold tracking-wider text-muted-foreground uppercase";
