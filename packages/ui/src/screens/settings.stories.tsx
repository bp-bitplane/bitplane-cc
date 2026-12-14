import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { DEFAULT_ACCENT } from "../accent";
import { Button, Checkbox, Dialog, DialogContent, Input } from "../index";
import {
  AccentPicker,
  DaemonCard,
  type DaemonFact,
  EffectLines,
  EnvTable,
  EnvTableRow,
  SettingsField,
  type SettingsHost,
  SettingsLayout,
  SettingsNotice,
  SettingsPageTitle,
  SettingsSection,
} from "../patterns";
import { BRANCH_PREFIX, DAEMON_FACTS, HOSTS } from "../patterns/fixtures";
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

function Settings({
  current,
  hostTone,
  children,
}: {
  current: string;
  hostTone?: SettingsHost["tone"];
  children: ReactNode;
}) {
  return (
    <AppShell
      overlay={
        <Dialog open>
          <DialogContent aria-label="Settings" className="top-10 w-auto">
            <SettingsLayout
              hosts={HOSTS.map((h) => ({
                id: h.id,
                label: h.label,
                title: h.title,
                tone: h.id === "mac" ? hostTone : undefined,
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

const CC_FILE = "~/.config/bitplane/cc.toml";
const HOST_FILE = "~/.config/bitplane/sessiond.toml";
