import type { Settings } from "@bitplane/protocol/schema";
import { SettingsSection } from "@bitplane/ui/patterns";
import { AGENT_ENV, type Edits, ENV, SHELL, unknownKeys } from "../../../backend/settings/draft";
import type { HostSettingsPage } from "../../../backend/state/hostSettings";
import { Code } from "../Code";
import { OtherKeys } from "../OtherKeys";
import { CaptureField } from "./CaptureField";
import { CommandField } from "./CommandField";
import { EnvField } from "./EnvField";
import type { FormProps } from "./fieldProps";
import { TextField } from "./TextField";

export function HostForm({
  page,
  settings,
  locked,
  onEdit,
}: {
  page: HostSettingsPage;
  settings: Settings;
  locked: boolean;
  onEdit: (edits: Edits) => void;
}) {
  const doc = settings.file.document;
  const form: FormProps = {
    doc,
    edits: page.edits,
    settings,
    locked,
    invalid: page.invalid,
    update: onEdit,
  };
  const others = unknownKeys(doc);
  return (
    <>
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
        <EnvField
          form={form}
          table={ENV}
          effective={settings.effective.env}
          next={settings.next.env}
        />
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
        <TextField
          form={form}
          path={SHELL}
          title="Shell"
          placeholder="Default: $SHELL, else your account's shell, else /bin/sh"
          description="An absolute path; leave empty for the default."
          describe={(r) =>
            `${r.shell.path} (${r.shell.source === "setting" ? "set here" : "default"})`
          }
        />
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
        <CaptureField form={form} />
      </SettingsSection>
      <SettingsSection title="Claude terminals" settingKey="agent.claude">
        <CommandField form={form} />
        <SettingsSection
          nested
          title="Environment for Claude terminals, on top of [env]"
          settingKey="env"
        >
          <EnvField
            form={form}
            table={AGENT_ENV}
            effective={settings.effective.agentClaudeEnv}
            next={settings.next.agentClaudeEnv}
          />
        </SettingsSection>
      </SettingsSection>
      {others.length > 0 && <OtherKeys keys={others} />}
    </>
  );
}

// biome-ignore lint/suspicious/noTemplateCurlyInString: TOML's ${VAR}, not JS
const VAR_REF = "${VAR}";
