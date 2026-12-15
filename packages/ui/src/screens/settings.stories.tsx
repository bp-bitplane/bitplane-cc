import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { DEFAULT_ACCENT } from "../accent";
import { Button, Dialog, DialogContent, Input } from "../index";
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
  HostIconPicker,
  PendingDot,
  SettingsAction,
  SettingsCheckbox,
  SettingsField,
  type SettingsHost,
  SettingsLayout,
  SettingsNotice,
  SettingsPage,
  SettingsSaveBar,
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

export const GatewayIconPicker: StoryObj = {
  name: "Gateway page, host icon picker",
  render: () => (
    <Settings current={gatewayId(BUILD)}>
      <GatewayPage gateway={BUILD} pickerOpen="gpu-1" />
    </Settings>
  ),
};

export const GatewayRestartPending: StoryObj = {
  name: "Gateway page, icon saved, restart pending",
  render: () => (
    <Settings current={gatewayId(LOCAL)}>
      <GatewayPage gateway={LOCAL} local saved={{ mac: "house" }} />
    </Settings>
  ),
};

export const GatewayStartedOutsideCc: StoryObj = {
  name: "Gateway page, restart pending, started outside cc",
  render: () => (
    <Settings current={gatewayId(BUILD)}>
      <GatewayPage gateway={BUILD} saved={{ "gpu-1": "bug" }} />
    </Settings>
  ),
};

export const GatewayIconFailed: StoryObj = {
  name: "Gateway page, icon not saved",
  render: () => (
    <Settings current={gatewayId(BUILD)}>
      <GatewayPage gateway={BUILD} iconError="host `gpu-1` isn't in config.toml any more" />
    </Settings>
  ),
};

export const GatewayTooOld: StoryObj = {
  name: "Gateway page, too old to save icons",
  render: () => (
    <Settings current={gatewayId(BUILD)}>
      <GatewayPage gateway={BUILD} old />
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
    <SettingsPage
      title="cc"
      path={CC_FILE}
      locked={locked}
      notices={
        locked && (
          <SettingsNotice tone="destructive">
            <b>Line 3: expected a string</b>. cc is using its defaults; fix the file by hand.
            Editing is locked.
          </SettingsNotice>
        )
      }
    >
      <SettingsField
        label="Accent colour"
        settingKey="accent"
        width="full"
        warnings={locked ? ["accent must be a colour"] : undefined}
        description="Applied and saved at once. Edits made to the file by hand apply the next time cc starts."
      >
        <AccentPicker value={locked ? DEFAULT_ACCENT : "#7c8cff"} disabled={locked} />
      </SettingsField>
      <SettingsField
        label="Branch prefix"
        settingKey="branch-prefix"
        width="sm"
        description="Create plane fills the branch in as this prefix followed by the plane id."
      >
        <Input
          defaultValue={BRANCH_PREFIX}
          placeholder="e.g. alfonz/"
          spellCheck={false}
          className="font-mono"
        />
      </SettingsField>
      <SettingsSection
        title="Other keys"
        description="Set in the file, not editable here: this cc doesn't know them."
      >
        <div className="font-mono text-sm text-muted-foreground">experimental.graph = true</div>
      </SettingsSection>
    </SettingsPage>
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
    <SettingsPage
      title={title}
      path={HOST_FILE}
      status={
        failed ? (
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
        )
      }
      notices={
        pending && (
          <SettingsNotice tone="pending">
            Saved, not in effect yet — restart the daemon (↻ above) to apply.
          </SettingsNotice>
        )
      }
      footer={<SettingsSaveBar dirty={pending ? 0 : 1} />}
    >
      <SettingsSection
        title="Environment"
        settingKey="env"
        description={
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
        settingKey="terminal"
        description={
          <>
            Regular terminals start as login shells (<Code>-l</Code>); the login-shell capture uses
            the same shell. Claude terminals don't use a shell.
          </>
        }
      >
        <SettingsField
          label="Shell"
          settingKey="shell"
          edited={!pending}
          description="An absolute path; leave empty for the default."
        >
          <Input
            placeholder="Default: $SHELL, else your account's shell, else /bin/sh"
            className="font-mono"
          />
        </SettingsField>
      </SettingsSection>
      <SettingsSection
        title="Login-shell environment"
        settingKey="capture"
        description={
          <>
            The daemon runs your shell once at startup and copies its environment (<Code>PATH</Code>{" "}
            from your profile, nvm, …). Off, or when it fails or times out, sessions start from the
            daemon's own environment. <Code>[env]</Code> applies on top either way.
          </>
        }
      >
        <SettingsCheckbox
          label="Start sessions from my login shell's environment"
          settingKey={["enabled", "timeout_secs"]}
          defaultChecked
        >
          <div className="flex items-center gap-1.5">
            Give up after
            <Input aria-label="Capture timeout in seconds" defaultValue="10" className="w-16" />
            seconds
          </div>
        </SettingsCheckbox>
      </SettingsSection>
      <SettingsSection title="Claude terminals" settingKey="agent.claude">
        <SettingsField
          label="Claude binary"
          settingKey="command"
          description={
            <>
              Claude terminals run this binary directly, with no shell in between. Leave empty to
              find <Code>claude</Code> on the <Code>PATH</Code> a Claude terminal gets, after{" "}
              <Code>[env]</Code> and <Code>[agent.claude.env]</Code>.
            </>
          }
        >
          <Input placeholder="claude (from PATH)" className="font-mono" />
        </SettingsField>
        <SettingsSection
          nested
          title="Environment for Claude terminals, on top of [env]"
          settingKey="env"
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
      <SettingsSection
        title="Other keys"
        description="Set in the file, not editable here: this cc doesn't know them."
      >
        <div className="font-mono text-sm text-muted-foreground">
          modules.graph = {"{ enabled = true }"}
        </div>
      </SettingsSection>
    </SettingsPage>
  );
}

function GatewayPage({
  gateway,
  local = false,
  pickerOpen,
  saved = {},
  old = false,
  iconError,
}: {
  gateway: FilterGateway;
  local?: boolean;
  /** The host whose icon picker is open. */
  pickerOpen?: string;
  /** Icons saved to config.toml but not in effect yet, by host. */
  saved?: Record<string, string>;
  /** A gateway too old to save icons. */
  old?: boolean;
  iconError?: string;
}) {
  const failed = gateway.status === "failed";
  const pending = Object.keys(saved).length > 0;
  const planes = gateway.hosts.reduce((sum, h) => sum + (h.planes ?? 0), 0);
  return (
    <SettingsPage
      title={gateway.name}
      status={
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
          restartAttention={pending}
          restartTitle={
            pending ? "Restart the gateway to apply saved settings" : "Restart the gateway"
          }
          outside={!local && pending ? OUTSIDE_CC : undefined}
          onRestart={local ? noop : undefined}
        />
      }
    >
      <SettingsField
        label="Name"
        width="sm"
        description="Shown in the host filter and in host titles (gpu-1 · via build). Saved at once."
      >
        <Input defaultValue={gateway.name} />
      </SettingsField>
      <SettingsField
        label="URL"
        locked={local}
        description={
          local
            ? "cc starts this gateway itself, on this address."
            : "Where the gateway listens. Saved at once; cc reconnects to the new address."
        }
      >
        <Input defaultValue={gateway.url} spellCheck={false} className="font-mono" />
      </SettingsField>
      <SettingsSection
        title="Hosts"
        description={
          <>
            Hosts come from the gateway's <Code>config.toml</Code>, read when the gateway starts. A
            host's icon is saved there at once and shows once the gateway restarts.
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
          <ul aria-label="Hosts" className="m-0 flex list-none flex-col gap-1.5 p-0">
            {gateway.hosts.map((host) => (
              <li key={host.id} className="flex items-center gap-2">
                <StatusDot state={host.state} />
                <HostIconPicker
                  value={saved[host.id] ?? host.icon}
                  defaultIcon={host.id === "mac" ? "laptop" : "server"}
                  colour={host.colour}
                  host={host.label}
                  open={pickerOpen === host.id}
                  disabled={old}
                  disabledTitle="Update the gateway to change icons"
                />
                <Button variant="link" title={host.title}>
                  {host.label}
                </Button>
                {saved[host.id] && <PendingDot title="Applies after the gateway restarts" />}
                {host.behind && <BehindMark version={host.behind} />}
                <span className="text-sm text-faint-foreground">
                  {host.planes ?? 0} {host.planes === 1 ? "plane" : "planes"}
                </span>
              </li>
            ))}
          </ul>
        )}
        {iconError && (
          <p className="m-0 mt-2 text-sm text-destructive">Couldn't save: {iconError}</p>
        )}
      </SettingsSection>
      <SettingsSection title="Remove gateway">
        <SettingsAction
          action="Remove gateway"
          tone="destructive"
          disabled={local}
          description={
            local
              ? "cc starts this gateway itself, so it can't be removed."
              : "Its hosts and their planes disappear from cc; nothing on the server changes."
          }
        />
      </SettingsSection>
    </SettingsPage>
  );
}

function AddGatewayPage({ url = "", error }: { url?: string; error?: string }) {
  return (
    <SettingsPage title="Add gateway">
      <SettingsField label="URL" error={error} description="Where the gateway listens.">
        <Input
          placeholder="http://server:7420"
          defaultValue={url}
          spellCheck={false}
          className="font-mono"
        />
      </SettingsField>
      <SettingsField
        label="Name"
        width="sm"
        description="Shown in the host filter and in host titles."
      >
        <Input placeholder="e.g. build" />
      </SettingsField>
      <SettingsAction
        action="Add gateway"
        tone="primary"
        disabled={url === ""}
        description={
          <>
            Hosts come from the gateway's <Code>config.toml</Code>, read when the gateway starts.
          </>
        }
      />
    </SettingsPage>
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

const OUTSIDE_CC = "Started outside cc: restart bpg-server on its machine.";
const LOCAL_GATEWAY_FILE = "~/.config/bitplane/gateway/config.toml";
const CC_FILE = "~/.config/bitplane/cc.toml";
const HOST_FILE = "~/.config/bitplane/sessiond.toml";
