import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "#components/button";
import { Dialog, DialogContent } from "#components/dialog";
import { Input } from "#components/input";
import {
  type CommandGroup,
  CommandPalette,
  DaemonCard,
  EffectLines,
  EnvTable,
  EnvTableRow,
  FileTabHeader,
  type FilterGateway,
  HostErrorBox,
  KindIcon,
  PlaneBadges,
  ReconnectingOverlay,
  SettingsField,
  SettingsLayout,
  SettingsPageTitle,
  SettingsSection,
  SourceControlSection,
} from "../patterns";
import {
  BITPLANE_CC_REPO,
  DAEMON_FACTS,
  GATEWAYS,
  HOSTS,
  PLANES,
  UNREACHABLE_GATEWAY,
} from "../patterns/fixtures";
import { ToolActions } from "./parts";
import { AppShell, WindowFrame } from "./shell";
import { FakeDiff } from "./stand-ins/FakeDiff";
import { CLAUDE, FakeTerminal } from "./stand-ins/FakeTerminal";
import { FakeTree } from "./stand-ins/FakeTree";

/** How the patterns compose into the cc window; each pattern's states live in its own stories. */
const meta: Meta = {
  title: "Screens",
  parameters: { layout: "padded" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const Session: StoryObj = {
  render: () => (
    <AppShell
      activeTab="s2"
      tool="source-control"
      toolActions={<ToolActions tool="source-control" />}
      toolPanel={
        <div className="h-full overflow-auto">
          <SourceControlSection {...BITPLANE_CC_REPO} />
          <SourceControlSection name="bitplane-sessiond" branch="main" behind={3} groups={[]} />
        </div>
      }
    >
      <FakeTerminal lines={CLAUDE} cursor={false} />
    </AppShell>
  ),
};

export const FileTab: StoryObj = {
  render: () => (
    <AppShell
      fileTabs={[{ id: "f-theme", label: "theme.css" }]}
      activeTab="f-theme"
      tool="files"
      toolActions={<ToolActions tool="files" />}
      toolPanel={<FakeTree />}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <FileTabHeader path="src/theme.css" diffLayout="unified" />
        <FakeDiff />
      </div>
    </AppShell>
  ),
};

export const Hosts: StoryObj = {
  render: () => (
    <AppShell
      gateways={FAILING}
      hostErrors={
        <>
          <HostErrorBox
            title="gpu-1 · via build"
            phase="connect"
            message="connection refused (os error 111)"
          />
          <HostErrorBox
            title="lab"
            phase="gateway"
            message="error sending request for url (http://lab.example.com:7420/hello)"
          />
        </>
      }
      planes={PLANES.map((p) => (p.host === "gpu-1" ? { ...p, stale: true } : p))}
      plane="train-embeddings"
    >
      <div className="relative flex min-h-0 flex-1 flex-col">
        <FakeTerminal cursor={false} />
        <ReconnectingOverlay>Reconnecting to build…</ReconnectingOverlay>
      </div>
    </AppShell>
  ),
};

export const Palette: StoryObj = {
  render: () => (
    <AppShell
      activeTab="s2"
      overlay={
        <CommandPalette
          open
          label="Switch to plane"
          placeholder="Switch to plane…"
          onPick={() => {}}
          groups={PALETTE_GROUPS}
        />
      }
    >
      <FakeTerminal lines={CLAUDE} cursor={false} />
    </AppShell>
  ),
};

export const Settings: StoryObj = {
  render: () => (
    <AppShell
      overlay={
        <Dialog open>
          <DialogContent aria-label="Settings" className="top-10 w-auto">
            <SettingsLayout
              hosts={HOSTS.map((h) => ({ id: h.id, label: h.label, title: h.title }))}
              current="mac"
              className="h-160"
            >
              <SettingsPageTitle title="This Mac" path="~/.config/bitplane/sessiond.toml" />
              <DaemonCard
                status="connected"
                summary="v0.9.2 · up 3h 12m · local"
                facts={DAEMON_FACTS.filter((fact) => fact.label !== "Settings")}
              />
              <SettingsSection
                title="Environment"
                settingKey="[env]"
                help="Added to every session's environment, on top of the login-shell environment."
              >
                <EnvTable label="[env]" onAdd={() => {}}>
                  <EnvTableRow name="EDITOR" value="nvim" effect={<EffectLines now="nvim" />} />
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
                </EnvTable>
              </SettingsSection>
              <SettingsSection title="Terminal" settingKey="[terminal]">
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
              <div className="sticky bottom-0 -mx-6 mt-auto flex items-center justify-end gap-2 border-t bg-panel px-6 py-3">
                <span className="text-muted-foreground">1 unsaved change</span>
                <Button>Discard</Button>
                <Button variant="primary">Save</Button>
              </div>
            </SettingsLayout>
          </DialogContent>
        </Dialog>
      }
    >
      <FakeTerminal />
    </AppShell>
  ),
};

const FAILING: FilterGateway[] = [
  ...GATEWAYS.map((g) => ({
    ...g,
    hosts: g.hosts.map((h) => (h.id === "gpu-1" ? { ...h, state: "error" as const } : h)),
  })),
  UNREACHABLE_GATEWAY,
];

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
    ],
  },
];
