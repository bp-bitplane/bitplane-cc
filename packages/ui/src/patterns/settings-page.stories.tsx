import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Input } from "#components/input";
import { DaemonCard } from "./daemon-card";
import { DAEMON_FACTS } from "./fixtures";
import {
  AccentPicker,
  SettingsField,
  type SettingsGateway,
  type SettingsHost,
  SettingsLayout,
  SettingsNotice,
  SettingsPageTitle,
  SettingsSection,
} from "./settings-layout";

const meta: Meta = { title: "Patterns/Settings page" };
export default meta;

function gateways(tone?: SettingsHost["tone"]): SettingsGateway[] {
  return [
    {
      id: "gateway-local",
      name: "This computer",
      status: "connected",
      hosts: [{ id: "local", label: "This computer", tone }],
    },
  ];
}

export const CcPage: StoryObj = {
  name: "cc page",
  render: function Render() {
    const [accent, setAccent] = useState("#4cb8b4");
    return (
      <div className="overflow-hidden rounded-lg border border-input bg-panel">
        <SettingsLayout gateways={gateways()} current="cc">
          <SettingsPageTitle title="cc" path="~/.config/bitplane/cc.toml" />
          <SettingsField
            label="Accent colour"
            settingKey="accent"
            help="Applied and saved at once. Edits made to the file by hand apply the next time cc starts."
          >
            <AccentPicker value={accent} onChange={setAccent} />
          </SettingsField>
          <SettingsSection
            title="Other keys"
            help="Set in the file, not editable here: this cc doesn't know them."
          >
            <div className="font-mono text-sm text-muted-foreground">experimental.graph = true</div>
          </SettingsSection>
        </SettingsLayout>
      </div>
    );
  },
};

export const CcPageLocked: StoryObj = {
  name: "cc page (invalid file)",
  render: () => (
    <div className="overflow-hidden rounded-lg border border-input bg-panel">
      <SettingsLayout gateways={gateways("destructive")} current="cc">
        <SettingsPageTitle title="cc" path="~/.config/bitplane/cc.toml" />
        <SettingsNotice tone="destructive">
          <b>Line 3: expected a string</b>. cc is using its defaults; fix the file by hand. Editing
          is locked.
        </SettingsNotice>
        <SettingsField
          label="Accent colour"
          settingKey="accent"
          locked
          warnings={["accent must be a colour"]}
        >
          <AccentPicker value="#4cb8b4" disabled />
        </SettingsField>
      </SettingsLayout>
    </div>
  ),
};

export const HostPage: StoryObj = {
  render: () => (
    <div className="overflow-hidden rounded-lg border border-input bg-panel">
      <SettingsLayout gateways={gateways("pending")} current="local">
        <SettingsPageTitle title="This computer" path="~/.config/bitplane/sessiond.toml" />
        <DaemonCard
          status="connected"
          summary="v0.9.2 · up 3h 12m · local"
          facts={DAEMON_FACTS}
          restartAttention
        />
        <SettingsNotice tone="pending">
          Saved settings take effect after the daemon restarts.
        </SettingsNotice>
        <SettingsSection title="Terminal" settingKey="[terminal]">
          <SettingsField label="Shell" settingKey="shell" edited>
            <Input aria-label="Shell" defaultValue="/bin/zsh" className="w-60 font-mono" />
          </SettingsField>
        </SettingsSection>
      </SettingsLayout>
    </div>
  ),
};
