import { COMMAND } from "../../../backend/settings/draft";
import { Code } from "../Code";
import type { FormProps } from "./fieldProps";
import { TextField } from "./TextField";

export function CommandField({ form }: { form: FormProps }) {
  const { claudeCommand } = form.settings.next;
  const onPath = claudeCommand.source === "path" ? claudeCommand.path : null;
  return (
    <TextField
      form={form}
      path={COMMAND}
      title="Claude binary"
      placeholder={onPath ?? "claude, found on the Claude-terminal PATH"}
      description={
        <>
          Claude terminals run this binary directly, with no shell in between. Leave empty to find{" "}
          <Code>claude</Code> on the <Code>PATH</Code> a Claude terminal gets, after{" "}
          <Code>[env]</Code> and <Code>[agent.claude.env]</Code>.
        </>
      }
      describe={(r) =>
        `${r.claudeCommand.path ?? "not found"} (${r.claudeCommand.source === "setting" ? "set here" : "found on PATH"})`
      }
      warning={(value) =>
        value.startsWith("/") || value.startsWith("${")
          ? null
          : // biome-ignore lint/suspicious/noTemplateCurlyInString: TOML's ${VAR}, not JS
            "Must be an absolute path, or claude is looked up on PATH instead. ${VAR} works, e.g. ${HOME}/.local/bin/claude."
      }
    />
  );
}
