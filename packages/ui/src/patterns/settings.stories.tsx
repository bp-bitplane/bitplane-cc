import type { Meta, StoryObj } from "@storybook/react-vite";
import { DaemonCard } from "./daemon-card";
import { EffectLines, EnvTable, EnvTableRow } from "./env-table";
import { DAEMON_FACTS } from "./fixtures";

const meta: Meta = { title: "Patterns/Settings" };
export default meta;

export const DaemonCards: StoryObj = {
  render: () => (
    <div className="flex w-150 flex-col gap-3">
      <DaemonCard
        status="connected"
        summary="v0.9.2 · up 3h 12m · local"
        facts={DAEMON_FACTS}
        restartAttention
      />
      <DaemonCard status="restarting" summary="Restarting…" restartDisabled />
      <DaemonCard
        status="failed"
        summary="Restart failed"
        error="Restart failed: socket in use. Log: ~/.cache/bitplane/sessiond.log"
        onDismissError={() => {}}
        restartDisabled
      />
      <DaemonCard status="stopped" summary="Not running" restartDisabled />
      <DaemonCard status="connected" summary="v0.9.2 · up 2d 4h · remote" update="0.10.0" />
      <DaemonCard
        status="connected"
        summary="v0.9.2 · up 6h · run on the host"
        userRun="This daemon is run on the host; restart it there"
      />
    </div>
  ),
};

export const Environment: StoryObj = {
  render: () => (
    <div className="w-150">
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
          value="$PATH:~/bin"
          tone="warning"
          effect={
            <EffectLines now="/usr/bin:/bin" warnings={["PATH is captured from the login shell"]} />
          }
        />
        <EnvTableRow
          name="NODE_OPTIONS"
          value={null}
          edited
          effect={<EffectLines now="(unset)" unsaved />}
        />
      </EnvTable>
    </div>
  ),
};

export const Locked: StoryObj = {
  name: "Environment, file invalid",
  render: () => (
    <div className="w-150">
      <EnvTable label="[env]">
        <EnvTableRow name="EDITOR" value="nvim" locked effect={<EffectLines now="nvim" />} />
      </EnvTable>
    </div>
  ),
};
