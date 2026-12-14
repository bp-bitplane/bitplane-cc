import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { DEFAULT_ACCENT } from "../accent";
import { Button, Checkbox, Dialog, DialogContent, Input } from "../index";
import {
  AccentPicker,
  ADD_GATEWAY_PAGE,
  BehindMark,
  DaemonCard,
  type DaemonFact,
  EffectLines,
  EnvTable,
  EnvTableRow,
  type FilterGateway,
  GatewayCard,
  SettingsField,
  type SettingsHost,
  SettingsLayout,
  SettingsNotice,
  SettingsPageTitle,
  SettingsSection,
  StatusDot,
} from "../patterns";
import {
  BRANCH_PREFIX,
  DAEMON_FACTS,
  GATEWAYS,
  HOSTS,
  UNREACHABLE_GATEWAY,
} from "../patterns/fixtures";
import { AppShell, WindowFrame } from "./shell";
import { FakeTerminal } from "./stand-ins/FakeTerminal";

const meta: Meta = {
  title: "Screens/Settings",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const Cc: StoryObj = {
  name: "cc page",
  render: () => (
    <Settings current="cc">
      <CcPage />
    </Settings>
  ),
};

export const CcLocked: StoryObj = {
  name: "cc page, invalid file",
  render: () => (
    <Settings current="cc">
      <CcPage locked />
    </Settings>
  ),
};

export const Host: StoryObj = {
  name: "Host page",
  render: () => (
    <Settings current="mac">
      <HostPage />
    </Settings>
  ),
};

export const HostDaemonError: StoryObj = {
  name: "Host page, daemon failed",
  render: () => (
    <Settings current="mac">
      <HostPage daemon="failed" />
    </Settings>
  ),
};

export const HostUpdate: StoryObj = {
  name: "Remote host, update available",
  render: () => (
    <Settings current="build">
      <HostPage host="build" daemon="update" />
    </Settings>
  ),
};

export const HostUserRun: StoryObj = {
  name: "Remote host, daemon run on the host",
  render: () => (
    <Settings current="gpu-1">
      <HostPage host="gpu-1" daemon="user-run" />
    </Settings>
  ),
};

export const HostPendingRestart: StoryObj = {
  name: "Host page, restart pending",
  render: () => (
    <Settings current="mac" hostTone="pending">
      <HostPage daemon="pending" />
    </Settings>
  ),
};

export const Gateway: StoryObj = {
  name: "Gateway page",
  render: () => (
    <Settings current={gatewayId(BUILD)}>
      <GatewayPage gateway={BUILD} />
    </Settings>
  ),
};

export const LocalGateway: StoryObj = {
  name: "Gateway page, this computer",
  render: () => (
    <Settings current={gatewayId(LOCAL)}>
      <GatewayPage gateway={LOCAL} local />
    </Settings>
  ),
};

export const GatewayUnreachable: StoryObj = {
  name: "Gateway page, unreachable",
  render: () => (
    <Settings current={gatewayId(UNREACHABLE_GATEWAY)} gateways={WITH_UNREACHABLE}>
      <GatewayPage gateway={UNREACHABLE_GATEWAY} />
    </Settings>
  ),
};

export const GatewayCollapsed: StoryObj = {
  name: "Gateway collapsed",
  render: () => (
    <Settings current="cc" collapsed={[gatewayId(BUILD)]}>
      <CcPage />
    </Settings>
  ),
};

export const AddGateway: StoryObj = {
  name: "Add gateway",
  render: () => (
    <Settings current={ADD_GATEWAY_PAGE}>
      <AddGatewayPage />
    </Settings>
  ),
};

export const AddGatewayFailed: StoryObj = {
  name: "Add gateway, failed",
  render: () => (
    <Settings current={ADD_GATEWAY_PAGE}>
      <AddGatewayPage url="build.lan" error="relative URL without a base" />
    </Settings>
  ),
};

function Settings({
  current,
  hostTone,
  gateways = GATEWAYS,
  collapsed = [],
  children,
}: {
  current: string;
  hostTone?: SettingsHost["tone"];
  gateways?: FilterGateway[];
  collapsed?: string[];
  children: ReactNode;
}) {
  return (
    <AppShell
      overlay={
        <Dialog open>
          <DialogContent aria-label="Settings" className="top-10 w-auto">
            <SettingsLayout
              gateways={gateways.map((g) => ({
                id: gatewayId(g),
                name: g.name,
                status: g.status,
                defaultCollapsed: collapsed.includes(gatewayId(g)),
                hosts: g.hosts.map((h) => ({
                  id: h.id,
                  label: h.label,
                  title: h.title,
                  tone: h.id === "mac" ? hostTone : undefined,
                })),
              }))}
              current={current}
              className="h-160"
            >
              {children}
            </SettingsLayout>
          </DialogContent>
        </Dialog>
      }
    >
      <FakeTerminal />
    </AppShell>
  );
}

function CcPage({ locked = false }: { locked?: boolean }) {
  return (
    <>
      <SettingsPageTitle title="cc" path={CC_FILE} />
      {locked && (
        <SettingsNotice tone="destructive">
          <b>Line 3: expected a string</b>. cc is using its defaults; fix the file by hand. Editing
          is locked.
        </SettingsNotice>
      )}
      <SettingsField
        label="Accent colour"
        settingKey="accent"
        locked={locked}
        warnings={locked ? ["accent must be a colour"] : undefined}
        help="Applied and saved at once. Edits made to the file by hand apply the next time cc starts."
      >
        <AccentPicker value={locked ? DEFAULT_ACCENT : "#7c8cff"} disabled={locked} />
      </SettingsField>
      <SettingsField
        label="Branch prefix"
        settingKey="branch-prefix"
        locked={locked}
        help="Create plane fills the branch in as this prefix followed by the plane id."
      >
        <Input
          aria-label="Branch prefix"
          defaultValue={BRANCH_PREFIX}
          placeholder="e.g. alfonz/"
          disabled={locked}
          spellCheck={false}
          className="w-60 font-mono"
        />
      </SettingsField>
      <OtherKeys>experimental.graph = true</OtherKeys>
    </>
  );
}

function HostPage({
  host = "mac",
  daemon = "ok",
}: {
  host?: string;
  daemon?: "ok" | "failed" | "pending" | "update" | "user-run";
}) {
  const title = HOSTS.find((h) => h.id === host)?.title ?? host;
  const pending = daemon === "pending";
  const failed = daemon === "failed";
  const facts: DaemonFact[] = pending
    ? DAEMON_FACTS
    : DAEMON_FACTS.filter((fact) => fact.label !== "Settings");
  return (
    <>
      <SettingsPageTitle title={title} path={HOST_FILE} />
      {failed ? (
        <DaemonCard
          status="failed"
          summary="Restart failed"
          facts={facts}
          error="Restart failed: socket in use. Log: ~/Library/Logs/bitplane/sessiond.log"
        />
      ) : (
        <DaemonCard
          status="connected"
          summary={`v0.9.2 · up 3h 12m · ${SUMMARY_WHERE[daemon] ?? "local"}`}
          facts={facts}
          update={daemon === "update" ? "0.10.0" : undefined}
          userRun={
            daemon === "user-run" ? "This daemon is run on the host; restart it there" : undefined
          }
          restartAttention={pending}
          restartTitle={pending ? "Restart the daemon to apply saved settings" : undefined}
        />
      )}
      {pending && (
        <SettingsNotice tone="pending">
          Saved, not in effect yet — restart the daemon (↻ above) to apply.
        </SettingsNotice>
      )}
      <SettingsSection
        title="Environment"
        settingKey="[env]"
        help={
          <>
            Added to every session's environment and to what the daemon runs itself (<Code>bp</Code>
            , <Code>git</Code>), on top of the login-shell environment. <Code>{VAR_REF}</Code> reads
            the value from below, <Code>VAR = false</Code> removes the variable, <Code>$$</Code> is
            a literal <Code>$</Code>. Regular terminals get it before your shell profile runs.
          </>
        }
      >
        <EnvTable label="[env]" onAdd={noop}>
          <EnvTableRow name="EDITOR" value="nvim" effect={<EffectLines now="nvim" />} />
          <EnvTableRow
            name="AWS_PROFILE"
            value="dev"
            tone={pending ? "pending" : undefined}
            effect={
              <EffectLines now={pending ? "prod" : "dev"} next={pending ? "dev" : undefined} />
            }
          />
          <EnvTableRow
            name="PATH"
            value="${PATH}:${HOME}/bin"
            tone="warning"
            effect={
              <EffectLines
                now="/opt/homebrew/bin:/usr/bin:/bin:/Users/me/bin"
                warnings={["PATH is captured from the login shell"]}
              />
            }
          />
          <EnvTableRow name="NODE_OPTIONS" value={null} effect={<EffectLines now="(unset)" />} />
        </EnvTable>
      </SettingsSection>
      <SettingsSection
        title="Terminal"
        settingKey="[terminal]"
        help={
          <>
            Regular terminals start as login shells (<Code>-l</Code>); the login-shell capture uses
            the same shell. Claude terminals don't use a shell.
          </>
        }
      >
        <SettingsField
          label="Shell"
          settingKey="shell"
          help="An absolute path; leave empty for the default."
        >
          <Input
            aria-label="Shell"
            placeholder="Default: $SHELL, else your account's shell, else /bin/sh"
            className="w-100 font-mono"
          />
        </SettingsField>
      </SettingsSection>
      <SettingsSection title="Login-shell environment" settingKey="[capture]">
        <SettingsField
          label="Capture"
          settingKey="enabled · timeout_secs"
          help={
            <>
              The daemon runs your shell once at startup and copies its environment (
              <Code>PATH</Code> from your profile, nvm, …). Off, or when it fails or times out,
              sessions start from the daemon's own environment. <Code>[env]</Code> applies on top
              either way.
            </>
          }
        >
          <label className="flex items-center gap-1.5">
            <Checkbox defaultChecked />
            Start sessions from my login shell's environment
          </label>
          <div className="flex items-center gap-1.5 pl-4">
            Give up after
            <Input aria-label="Capture timeout in seconds" defaultValue="10" className="w-16" />
            seconds
          </div>
        </SettingsField>
      </SettingsSection>
      <SettingsSection title="Claude terminals" settingKey="[agent.claude]">
        <SettingsField
          label="Claude binary"
          settingKey="command"
          help="Must be an absolute path, or claude is looked up on PATH instead. ${VAR} works, e.g. ${HOME}/.local/bin/claude."
        >
          <Input
            aria-label="Claude binary"
            placeholder="claude (from PATH)"
            className="w-100 font-mono"
          />
        </SettingsField>
        <SettingsSection
          sub
          title="Environment for Claude terminals, on top of [env]"
          settingKey="[agent.claude.env]"
        >
          <EnvTable label="[agent.claude.env]" onAdd={noop}>
            <EnvTableRow
              name="CLAUDE_CODE_USE_BEDROCK"
              value="1"
              effect={<EffectLines now="1" />}
            />
          </EnvTable>
        </SettingsSection>
      </SettingsSection>
      <OtherKeys>modules.graph = {"{ enabled = true }"}</OtherKeys>
      <SaveBar dirty={pending ? 0 : 1} />
    </>
  );
}

function GatewayPage({ gateway, local = false }: { gateway: FilterGateway; local?: boolean }) {
  const failed = gateway.status === "failed";
  const planes = gateway.hosts.reduce((sum, h) => sum + (h.planes ?? 0), 0);
  return (
    <>
      <SettingsPageTitle title={gateway.name} />
      <GatewayCard
        status={gateway.status}
        summary={
          failed ? "Unreachable" : `bpg-server 0.10.0 · ${local ? "started by cc" : "remote"}`
        }
        facts={
          failed
            ? []
            : [
                { label: "Hosts", value: String(gateway.hosts.length) },
                { label: "Planes", value: String(planes) },
              ]
        }
        error={failed ? `error sending request for url (${gateway.url}/hello)` : undefined}
      />
      <SettingsField
        label="Name"
        help="Shown in the host filter and in host titles (gpu-1 · via build). Saved at once."
      >
        <Input aria-label="Gateway name" defaultValue={gateway.name} className="w-60" />
      </SettingsField>
      <SettingsField
        label="URL"
        help={
          local
            ? "cc starts this gateway itself, on this address."
            : "Where the gateway listens. Saved at once; cc reconnects to the new address."
        }
      >
        <Input
          aria-label="Gateway URL"
          defaultValue={gateway.url}
          disabled={local}
          spellCheck={false}
          className="w-100 font-mono"
        />
      </SettingsField>
      <SettingsSection
        title="Hosts"
        help={
          <>
            Hosts come from the gateway's <Code>config.toml</Code>, read when the gateway starts.
            {local && (
              <>
                {" "}
                This computer's is <Code>{LOCAL_GATEWAY_FILE}</Code>{" "}
                <Button variant="link" className="text-current underline">
                  Reveal
                </Button>
              </>
            )}
          </>
        }
      >
        {failed ? (
          <p className="m-0 text-muted-foreground">
            None listed: cc can't reach the gateway to ask.
          </p>
        ) : (
          <ul aria-label="Hosts" className="m-0 flex list-none flex-col p-0">
            {gateway.hosts.map((host) => (
              <li key={host.id} className="flex items-center gap-2 py-1">
                <StatusDot state={host.state} />
                <Button variant="link" title={host.title}>
                  {host.label}
                </Button>
                {host.behind && <BehindMark version={host.behind} />}
                <span className="text-sm text-faint-foreground">
                  {host.planes ?? 0} {host.planes === 1 ? "plane" : "planes"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
      <SettingsSection title="Remove gateway">
        {local ? (
          <p className="m-0 text-sm text-faint-foreground">
            cc starts this gateway itself, so it can't be removed.
          </p>
        ) : (
          <div className="flex items-center gap-3">
            <Button variant="danger">Remove gateway</Button>
            <span className="text-sm text-faint-foreground">
              Its hosts and their planes disappear from cc; nothing on the server changes.
            </span>
          </div>
        )}
      </SettingsSection>
    </>
  );
}

function AddGatewayPage({ url = "", error }: { url?: string; error?: string }) {
  return (
    <>
      <SettingsPageTitle title="Add gateway" />
      <SettingsField label="URL" error={error} help="Where the gateway listens.">
        <Input
          aria-label="Gateway URL"
          placeholder="http://server:7420"
          defaultValue={url}
          aria-invalid={error ? true : undefined}
          spellCheck={false}
          className="w-100 font-mono"
        />
      </SettingsField>
      <SettingsField label="Name" help="Shown in the host filter and in host titles.">
        <Input aria-label="Gateway name" placeholder="e.g. build" className="w-60" />
      </SettingsField>
      <div className="py-2 pl-3.5">
        <Button variant="primary" disabled={url === ""}>
          Add gateway
        </Button>
      </div>
      <p className="m-0 mt-2 pl-3.5 text-sm text-faint-foreground">
        Hosts come from the gateway's <Code>config.toml</Code>, read when the gateway starts.
      </p>
    </>
  );
}

function SaveBar({ dirty }: { dirty: number }) {
  return (
    <div className="sticky bottom-0 -mx-6 mt-auto flex items-center justify-end gap-2 border-t bg-panel px-6 py-3">
      <span className="text-muted-foreground">
        {dirty === 0 ? "No unsaved changes" : `${dirty} unsaved change${dirty === 1 ? "" : "s"}`}
      </span>
      <Button disabled={dirty === 0}>Discard</Button>
      <Button variant="primary" disabled={dirty === 0}>
        Save
      </Button>
    </div>
  );
}

function OtherKeys({ children }: { children: ReactNode }) {
  return (
    <SettingsSection
      title="Other keys"
      help="Set in the file, not editable here: this cc doesn't know them."
    >
      <div className="font-mono text-sm text-muted-foreground">{children}</div>
    </SettingsSection>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono">{children}</code>;
}

const VAR_REF = "$" + "{VAR}";

function noop() {}

const SUMMARY_WHERE: Partial<Record<string, string>> = {
  update: "remote",
  "user-run": "run on the host",
};

function gatewayId(gateway: FilterGateway): string {
  return `gateway:${gateway.url}`;
}

const LOCAL = GATEWAYS[0] as FilterGateway;
const BUILD = GATEWAYS[1] as FilterGateway;
const WITH_UNREACHABLE = [...GATEWAYS, UNREACHABLE_GATEWAY];

const LOCAL_GATEWAY_FILE = "~/.config/bitplane/gateway/config.toml";
const CC_FILE = "~/.config/bitplane/cc.toml";
const HOST_FILE = "~/.config/bitplane/sessiond.toml";
