import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { Input } from "#components/input";
import { RadioGroup, RadioGroupItem } from "#components/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from "#components/select";
import { DaemonCard } from "../daemon-card";
import { EffectLines, EnvTable, EnvTableRow } from "../env-table";
import { DAEMON_FACTS } from "../fixtures";
import { AccentPicker } from "./accent-picker";
import { SettingsAction } from "./action";
import { SettingsCheckbox } from "./checkbox";
import { SettingsField } from "./field";
import { type SettingsGateway, type SettingsHost, SettingsLayout } from "./layout";
import { SettingsNotice } from "./notice";
import { SettingsPage } from "./page";
import { SettingsSaveBar } from "./save-bar";
import { SettingsSection } from "./section";

const meta: Meta = { title: "Patterns/Settings page" };
export default meta;

export const CcPage: StoryObj = {
  name: "cc page",
  render: function Render() {
    const [accent, setAccent] = useState("#4cb8b4");
    return (
      <Frame current="cc">
        <SettingsPage title="cc" path="~/.config/bitplane/cc.toml">
          <SettingsField
            label="Accent colour"
            settingKey="accent"
            width="full"
            description="Applied and saved at once. Edits made to the file by hand apply the next time cc starts."
          >
            <AccentPicker value={accent} onChange={setAccent} />
          </SettingsField>
          <SettingsSection
            title="Other keys"
            description="Set in the file, not editable here: this cc doesn't know them."
          >
            <div className="font-mono text-sm text-muted-foreground">experimental.graph = true</div>
          </SettingsSection>
        </SettingsPage>
      </Frame>
    );
  },
};

export const CcPageLocked: StoryObj = {
  name: "cc page (invalid file)",
  render: () => (
    <Frame current="cc" tone="destructive">
      <SettingsPage
        title="cc"
        path="~/.config/bitplane/cc.toml"
        locked
        notices={
          <SettingsNotice tone="destructive">
            <b>Line 3: expected a string</b>. cc is using its defaults; fix the file by hand.
            Editing is locked.
          </SettingsNotice>
        }
      >
        <SettingsField
          label="Accent colour"
          settingKey="accent"
          width="full"
          warnings={["accent must be a colour"]}
        >
          <AccentPicker value="#4cb8b4" disabled />
        </SettingsField>
      </SettingsPage>
    </Frame>
  ),
};

export const HostPage: StoryObj = {
  render: () => (
    <Frame current="local" tone="pending">
      <SettingsPage
        title="This computer"
        path="~/.config/bitplane/sessiond.toml"
        status={
          <DaemonCard
            status="connected"
            summary="v0.9.2 · up 3h 12m · local"
            facts={DAEMON_FACTS}
            restartAttention
          />
        }
        notices={
          <SettingsNotice tone="pending">
            Saved settings take effect after the daemon restarts.
          </SettingsNotice>
        }
        footer={<SettingsSaveBar dirty={1} />}
      >
        <SettingsSection title="Terminal" settingKey="terminal">
          <SettingsField label="Shell" settingKey="shell" edited>
            <Input defaultValue="/bin/zsh" className="font-mono" />
          </SettingsField>
        </SettingsSection>
      </SettingsPage>
    </Frame>
  ),
};

/**
 * A catalogue of the primitives on one page, not a spec: several of its keys (`daemon.*`,
 * `planes.*`, `terminal.scrollback_lines`, Restore defaults) exist in no daemon.
 */
export const FullHostPage: StoryObj = {
  name: "Host page, every kind of setting",
  render: () => (
    <Frame current="local" tone="pending" className="h-180">
      <SettingsPage
        title="This computer"
        path="~/.config/bitplane/sessiond.toml"
        status={
          <DaemonCard
            status="connected"
            summary="v0.9.2 · up 3h 12m · local"
            facts={DAEMON_FACTS}
            restartAttention
          />
        }
        notices={
          <SettingsNotice tone="pending">
            Saved, not in effect yet — restart the daemon (↻ above) to apply.
          </SettingsNotice>
        }
        footer={<SettingsSaveBar dirty={3} />}
      >
        <SettingsSection
          title="Daemon"
          settingKey="daemon"
          description="How sessiond listens and what it logs. Changes apply after a restart."
        >
          <SettingsField
            label="Listen address"
            settingKey="listen"
            width="sm"
            description="Only the gateway on this computer connects here."
          >
            <Input defaultValue="127.0.0.1:7421" spellCheck={false} className="font-mono" />
          </SettingsField>
          <SettingsField label="Log level" settingKey="log_level" width="sm" edited>
            <Select<string>
              defaultValue="debug"
              items={LOG_LEVELS.map((level) => ({ value: level, label: level }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOG_LEVELS.map((level) => (
                  <SelectItem key={level} value={level}>
                    <SelectItemText>{level}</SelectItemText>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsField>
          <SettingsField
            label="Log file"
            settingKey="log_file"
            description="Rotated daily; the last 7 days are kept."
          >
            <Input
              defaultValue="~/Library/Logs/bitplane/sessiond.log"
              spellCheck={false}
              className="font-mono"
            />
          </SettingsField>
        </SettingsSection>
        <SettingsSection
          title="Environment"
          settingKey="env"
          description="Added to every session's environment, on top of the login-shell environment."
        >
          <EnvTable label="[env]" onAdd={() => {}}>
            <EnvTableRow name="EDITOR" value="nvim" effect={<EffectLines now="nvim" />} />
            <EnvTableRow
              name="AWS_PROFILE"
              value="dev"
              tone="pending"
              effect={<EffectLines now="prod" next="dev" />}
            />
            <EnvTableRow
              name="PATH"
              value="${PATH}:${HOME}/bin"
              tone="warning"
              effect={
                <EffectLines
                  now="/opt/homebrew/bin:/usr/bin:/bin"
                  warnings={["PATH is captured from the login shell"]}
                />
              }
            />
          </EnvTable>
        </SettingsSection>
        <SettingsSection
          title="Terminal"
          settingKey="terminal"
          description="Regular terminals; Claude terminals don't use a shell."
        >
          <SettingsField
            label="Shell"
            settingKey="shell"
            description="An absolute path; leave empty for the default."
          >
            <Input
              placeholder="Default: $SHELL, else your account's shell, else /bin/sh"
              className="font-mono"
            />
          </SettingsField>
          <SettingsField
            label="Scrollback"
            settingKey="scrollback_lines"
            width="xs"
            description="Lines each session keeps for reconnecting clients."
            warnings={["Above 50000, reconnecting gets slow"]}
          >
            <Input defaultValue="100000" />
          </SettingsField>
          <SettingsCheckbox
            label="Keep sessions running when the last client disconnects"
            settingKey="keep_alive"
            defaultChecked
          />
        </SettingsSection>
        <SettingsSection
          title="Login-shell environment"
          settingKey="capture"
          description="The daemon runs your shell once at startup and copies its environment. [env] applies on top either way."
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
            description="An absolute path, or claude is looked up on PATH."
          >
            <Input placeholder="claude (from PATH)" className="font-mono" />
          </SettingsField>
          <SettingsField
            label="When a session ends"
            settingKey="on_exit"
            width="full"
            edited
            description="What the tab does after Claude exits."
          >
            <RadioGroup defaultValue="keep" className="flex flex-col gap-1.5">
              <label className="flex items-center gap-2">
                <RadioGroupItem value="keep" /> Keep the tab with its last screen
              </label>
              <label className="flex items-center gap-2">
                <RadioGroupItem value="close" /> Close the tab
              </label>
              <label className="flex items-center gap-2">
                <RadioGroupItem value="restart" /> Start a new session in it
              </label>
            </RadioGroup>
          </SettingsField>
          <SettingsSection
            nested
            title="Environment for Claude terminals, on top of [env]"
            settingKey="env"
          >
            <EnvTable label="[agent.claude.env]" onAdd={() => {}}>
              <EnvTableRow
                name="CLAUDE_CODE_USE_BEDROCK"
                value="1"
                effect={<EffectLines now="1" />}
              />
            </EnvTable>
          </SettingsSection>
        </SettingsSection>
        <SettingsSection title="Planes" settingKey="planes">
          <SettingsField
            label="Planes directory"
            settingKey="root"
            edited
            error="~/planes-old doesn't exist"
            description="Where bp creates plane worktrees on this computer."
          >
            <Input defaultValue="~/planes-old" spellCheck={false} className="font-mono" />
          </SettingsField>
          <SettingsCheckbox
            label="Delete a plane's worktrees when its branch is merged"
            settingKey="prune_merged"
          />
        </SettingsSection>
        <SettingsSection
          title="Other keys"
          description="Set in the file, not editable here: this cc doesn't know them."
        >
          <div className="font-mono text-sm text-muted-foreground">
            modules.graph = {"{ enabled = true }"}
          </div>
        </SettingsSection>
        <SettingsSection title="Reset">
          <SettingsAction
            action="Restore defaults"
            tone="destructive"
            description="Rewrites sessiond.toml with the defaults. Your current file is kept as sessiond.toml.bak."
          />
        </SettingsSection>
      </SettingsPage>
    </Frame>
  ),
};

const LOG_LEVELS = ["error", "warn", "info", "debug", "trace"];

function Frame({
  current,
  tone,
  className = "h-130",
  children,
}: {
  current: string;
  tone?: SettingsHost["tone"];
  className?: string;
  children: ReactNode;
}) {
  const gateways: SettingsGateway[] = [
    {
      id: "gateway-local",
      name: "This computer",
      status: "connected",
      hosts: [{ id: "local", label: "This computer", tone }],
    },
  ];
  return (
    <div className="overflow-hidden rounded-lg border border-input bg-panel">
      <SettingsLayout gateways={gateways} current={current} className={className}>
        {children}
      </SettingsLayout>
    </div>
  );
}
