import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "#components/input";
import { EffectLines, EnvTable, EnvTableRow } from "../env-table";
import { SettingsAction } from "./action";
import { SettingsCheckbox } from "./checkbox";
import { SettingsField } from "./field";
import { SettingsNotice } from "./notice";
import { SettingsPage } from "./page";
import { SettingsSaveBar } from "./save-bar";
import { SettingsSection } from "./section";

/** Draws the content edge every block must start on. */
const edgeGuide: Decorator = (Story) => (
  <div className="relative flex min-h-130 w-180 flex-col rounded-lg border border-input bg-panel px-6 pt-4">
    <span
      aria-hidden
      className="pointer-events-none absolute top-0 bottom-0 left-6 w-px bg-destructive/50"
    />
    <Story />
  </div>
);

const meta: Meta = { title: "Patterns/Settings primitives", decorators: [edgeGuide] };
export default meta;

export const Fields: StoryObj = {
  render: () => (
    <SettingsPage title="Fields" path="~/.config/bitplane/example.toml">
      <SettingsField label="Plain" settingKey="plain" description="Width md, the default.">
        <Input defaultValue="value" />
      </SettingsField>
      <SettingsField label="Edited" settingKey="edited" edited width="sm">
        <Input defaultValue="changed" />
      </SettingsField>
      <SettingsField
        label="With warning"
        settingKey="warned"
        width="sm"
        warnings={["captured from the login shell"]}
      >
        <Input defaultValue="${PATH}" className="font-mono" />
      </SettingsField>
      <SettingsField label="With error" settingKey="url" error="relative URL without a base">
        <Input defaultValue="build.lan" className="font-mono" />
      </SettingsField>
      <SettingsField label="Locked" settingKey="locked" locked width="xs">
        <Input defaultValue="10" />
      </SettingsField>
    </SettingsPage>
  ),
};

export const Sections: StoryObj = {
  render: () => (
    <SettingsPage
      title="Sections"
      notices={<SettingsNotice tone="pending">Saved, not in effect yet.</SettingsNotice>}
      footer={<SettingsSaveBar dirty={2} />}
    >
      <SettingsSection
        title="Environment"
        settingKey="env"
        description="A section with a table, which takes the full width."
      >
        <EnvTable label="[env]" onAdd={() => {}}>
          <EnvTableRow name="EDITOR" value="nvim" effect={<EffectLines now="nvim" />} />
        </EnvTable>
      </SettingsSection>
      <SettingsSection title="Login-shell environment" settingKey="capture">
        <SettingsCheckbox
          label="Start sessions from my login shell's environment"
          settingKey={["enabled", "timeout_secs"]}
          description="Follow-up controls line up with the label text."
          defaultChecked
          edited
        >
          <div className="flex items-center gap-1.5">
            Give up after
            <Input aria-label="Capture timeout in seconds" defaultValue="10" className="w-16" />
            seconds
          </div>
        </SettingsCheckbox>
      </SettingsSection>
      <SettingsSection title="Claude terminals" settingKey="agent.claude">
        <SettingsField label="Claude binary" settingKey="command">
          <Input placeholder="claude (from PATH)" className="font-mono" />
        </SettingsField>
        <SettingsSection nested title="Nested section" settingKey="env">
          <SettingsField label="Inside nested" width="sm">
            <Input />
          </SettingsField>
        </SettingsSection>
      </SettingsSection>
      <SettingsSection title="Actions">
        <SettingsAction action="Add gateway" tone="primary" />
        <SettingsAction
          label="Remove gateway"
          action="Remove gateway"
          tone="destructive"
          description="Its hosts and their planes disappear from cc; nothing on the server changes."
        />
        <SettingsAction
          action="Remove gateway"
          tone="destructive"
          disabled
          description="cc starts this gateway itself, so it can't be removed."
        />
      </SettingsSection>
    </SettingsPage>
  ),
};

export const PageLocked: StoryObj = {
  name: "Page locked",
  render: () => (
    <SettingsPage
      title="Locked page"
      locked
      notices={
        <SettingsNotice tone="destructive">
          <b>Line 3: expected a string</b>. Editing is locked.
        </SettingsNotice>
      }
    >
      <SettingsField label="Field" settingKey="field" width="sm">
        <Input defaultValue="value" />
      </SettingsField>
      <SettingsCheckbox label="Checkbox" settingKey="enabled" defaultChecked />
      <SettingsSection title="Section">
        <SettingsField label="In a section">
          <Input />
        </SettingsField>
        <SettingsAction action="Action" />
      </SettingsSection>
    </SettingsPage>
  ),
};
