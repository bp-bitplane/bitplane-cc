import { Search } from "lucide-react";
import type { ReactNode } from "react";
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
  NativeSelect,
  RadioGroup,
  RadioGroupItem,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../src";
import {
  type CommandGroup,
  CommandPalette,
  FailureEnvelope,
  type FilterGateway,
  KindIcon,
  LogView,
  PlaneBadges,
  ProjectChip,
  ProjectChips,
  StatusDot,
} from "../../src/patterns";
import {
  CREATE_LOG,
  GATEWAYS,
  PLANES,
  POST_CREATE_LOG,
  UNREACHABLE_GATEWAY,
} from "../../src/patterns/fixtures";
import { AppShell } from "../shell";
import { CLAUDE, FakeTerminal } from "../stand-ins/FakeTerminal";
import type { Screen } from "./screen";

const GROUP = "Dialogs";

export const screens: Screen[] = [
  {
    id: "dialogs/palette",
    group: GROUP,
    title: "Palette (⌘P)",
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
  },
  {
    id: "dialogs/launcher",
    group: GROUP,
    title: "Launcher (⌘T)",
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
  },
  {
    id: "dialogs/create-empty",
    group: GROUP,
    title: "Create plane: Empty",
    render: () => (
      <WithDialog>
        <Modal title="Create plane" wide>
          <HostPicker />
          <CreateTabs current="empty" />
        </Modal>
      </WithDialog>
    ),
  },
  {
    id: "dialogs/create-no-host",
    group: GROUP,
    title: "Create plane: no host picked",
    render: () => (
      <WithDialog>
        <Modal title="Create plane" wide>
          <HostPicker picked={false} />
          <CreateTabs current="empty" />
        </Modal>
      </WithDialog>
    ),
  },
  {
    id: "dialogs/create-projects",
    group: GROUP,
    title: "Create plane: From projects",
    render: () => (
      <WithDialog>
        <Modal title="Create plane" wide>
          <HostPicker />
          <CreateTabs current="projects" />
        </Modal>
      </WithDialog>
    ),
  },
  {
    id: "dialogs/create-failure",
    group: GROUP,
    title: "Create plane: failure",
    render: () => (
      <WithDialog>
        <Modal title="Create plane" wide>
          <HostPicker />
          <CreateTabs current="projects" failed />
        </Modal>
      </WithDialog>
    ),
  },
  {
    id: "dialogs/duplicate",
    group: GROUP,
    title: "Duplicate plane",
    render: () => (
      <WithDialog>
        <Modal title="Duplicate bitplane-git-graph" wide>
          <HostPicker />
          <ProjectsForm
            branch="alfonz/bitplane-git-graph-2"
            members={[{ spec: "@bp/bitplane-cc" }, { spec: "@bp/bitplane-cli", branch: "main" }]}
            id="bitplane-git-graph-2"
          />
        </Modal>
      </WithDialog>
    ),
  },
  {
    id: "dialogs/post-create-log",
    group: GROUP,
    title: "Post-create log",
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
  },
  {
    id: "dialogs/close-session",
    group: GROUP,
    title: "Close session?",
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
  },
  {
    id: "dialogs/daemon-info",
    group: GROUP,
    title: "Session daemon info",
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
  },
  {
    id: "dialogs/confirm-update",
    group: GROUP,
    title: "Update restarts N sessions",
    render: () => (
      <WithDialog>
        <RestartDialog update />
      </WithDialog>
    ),
  },
  {
    id: "dialogs/confirm-restart",
    group: GROUP,
    title: "Restart the session daemon?",
    render: () => (
      <WithDialog>
        <RestartDialog />
      </WithDialog>
    ),
  },
  {
    id: "dialogs/gateways",
    group: GROUP,
    title: "Gateways",
    render: () => (
      <WithDialog>
        <GatewaysDialog gateways={GATEWAYS} />
      </WithDialog>
    ),
  },
  {
    id: "dialogs/gateways-failed",
    group: GROUP,
    title: "Gateways: unreachable, add failed",
    render: () => (
      <WithDialog>
        <GatewaysDialog
          gateways={[...GATEWAYS, UNREACHABLE_GATEWAY]}
          url="build.lan"
          addError="relative URL without a base"
        />
      </WithDialog>
    ),
  },
];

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

function CreateTabs({
  current,
  failed = false,
}: {
  current: "empty" | "projects";
  failed?: boolean;
}) {
  return (
    <Tabs defaultValue={current}>
      <TabsList>
        <TabsTrigger value="empty">Empty</TabsTrigger>
        <TabsTrigger value="projects">From projects</TabsTrigger>
      </TabsList>
      <TabsContent value="empty">
        <EmptyForm />
      </TabsContent>
      <TabsContent value="projects">
        <ProjectsForm
          branch="alfonz/login-redesign"
          members={[
            { spec: "@bp/bitplane-cc" },
            { spec: "@bp/bitplane-sessiond", branch: "alfonz/m2" },
          ]}
          id="login-redesign"
          failed={failed}
        />
      </TabsContent>
    </Tabs>
  );
}

function EmptyForm() {
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-muted-foreground">
        Makes an empty folder in the planes directory and opens a session in it. Turn it into a
        plane later with <code className="font-mono">bp create --here</code>.
      </p>
      <Field label="Id">
        <Input aria-label="Id" defaultValue="scratch" className="font-mono" />
      </Field>
      <DialogFooter>
        <Button>Cancel</Button>
        <Button variant="primary">Create</Button>
      </DialogFooter>
    </div>
  );
}

function ProjectsForm({
  branch,
  members,
  id,
  failed = false,
}: {
  branch: string;
  members: { spec: string; branch?: string }[];
  id: string;
  failed?: boolean;
}) {
  return (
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
      <Field label="Branch">
        <Input
          aria-label="Branch"
          defaultValue={branch}
          placeholder="feat/login"
          className="font-mono"
        />
      </Field>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <Legend>Projects</Legend>
        <ProjectChips>
          {members.map((m) => (
            <ProjectChip key={m.spec} spec={m.spec} branch={m.branch} branchPlaceholder={branch} />
          ))}
        </ProjectChips>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-2 left-2 size-3 text-faint-foreground"
            aria-hidden
          />
          <Input aria-label="Search projects" placeholder="Search projects…" className="pl-6" />
        </div>
        <div className="flex max-h-28 flex-col overflow-auto rounded-md border py-1">
          {PROJECTS.map(({ spec, missing }) => (
            <label
              key={spec}
              title={missing ? "Its source repo is missing" : undefined}
              className={`flex items-center gap-2 px-3 py-0.5 font-mono text-sm ${missing ? "text-faint-foreground" : ""}`}
            >
              <Checkbox defaultChecked={members.some((m) => m.spec === spec)} disabled={missing} />
              {spec}
            </label>
          ))}
        </div>
        <Button variant="link" className="self-start">
          Add path…
        </Button>
      </fieldset>
      <Field label="Id">
        <Input aria-label="Id" defaultValue={id} className="font-mono" />
      </Field>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <Legend>Branch</Legend>
        <RadioGroup defaultValue="resolve" aria-label="Branch intent">
          {INTENTS.map(({ value, label, title }) => (
            <label key={value} title={title} className="flex items-center gap-1.5">
              <RadioGroupItem value={value} />
              {label}
            </label>
          ))}
        </RadioGroup>
      </fieldset>
      <details className="flex flex-col gap-1.5">
        <summary className="cursor-pointer text-muted-foreground">Advanced</summary>
        <div className="mt-1.5 flex flex-col gap-1.5">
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
        <Button>Cancel</Button>
        <Button variant="primary">{failed ? "Retry" : "Create plane"}</Button>
      </DialogFooter>
    </div>
  );
}

/** The required host a plane is created on; hosts in error can't be picked. */
function HostPicker({ picked = true }: { picked?: boolean }) {
  const hosts = [...GATEWAYS.flatMap((g) => g.hosts)].map((h) =>
    h.id === "gpu-1" ? { ...h, state: "error" as const } : h,
  );
  return (
    <Field label="Host">
      <NativeSelect aria-label="Host" defaultValue={picked ? "mac" : ""} aria-invalid={!picked}>
        {!picked && <option value="">Pick a host…</option>}
        {hosts.map((h) => (
          <option key={h.id} value={h.id} disabled={h.state === "error"}>
            {h.title}
            {h.state !== "ready" && ` (${h.state})`}
          </option>
        ))}
      </NativeSelect>
      {!picked && <span className="text-sm text-destructive">Pick a host</span>}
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

const PROJECTS = [
  { spec: "@bp/bitplane-cc" },
  { spec: "@bp/bitplane-cli" },
  { spec: "@bp/bitplane-docs" },
  { spec: "@bp/bitplane-gateway", missing: true },
  { spec: "@bp/bitplane-protocol" },
  { spec: "@bp/bitplane-sessiond" },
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
