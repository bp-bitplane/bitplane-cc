import type { Resolved } from "@bitplane/protocol/schema";
import { Input } from "@bitplane/ui";
import { EffectInfo, EffectLines, SettingsField } from "@bitplane/ui/patterns";
import type { ReactNode } from "react";
import { draftValue, isEdited, type Path, withEdit } from "../../../backend/settings/draft";
import { effectTone, type FormProps, refusal, warningsAt } from "./fieldProps";
import { useFieldText } from "./useFieldText";

export function TextField({
  form,
  path,
  title,
  placeholder,
  description,
  describe,
  warning,
}: {
  form: FormProps;
  path: Path;
  title: string;
  placeholder: string;
  description: ReactNode;
  describe: (resolved: Resolved) => string;
  warning?: (value: string) => string | null;
}) {
  const { doc, edits, settings, update } = form;
  const value = draftValue(doc, edits, path);
  const field = useFieldText(typeof value === "string" ? value : "");
  const { text } = field;
  const edited = isEdited(edits, path);
  const warnings = edited ? [] : warningsAt(settings, path);
  const now = describe(settings.effective);
  const after = describe(settings.next);
  const key = path[path.length - 1];
  const fieldWarning = text && warning ? warning(text) : null;
  return (
    <SettingsField
      label={title}
      settingKey={key}
      description={description}
      edited={edited}
      warnings={fieldWarning ? [fieldWarning] : []}
      error={refusal(form, path)}
      info={
        <EffectInfo
          label={`${key}: what's in effect`}
          tone={effectTone({ warn: warnings.length > 0, pending: !edited && now !== after })}
        >
          <EffectLines now={now} next={after} unsaved={edited} warnings={warnings} />
        </EffectInfo>
      }
    >
      <Input
        className="font-mono"
        placeholder={placeholder}
        spellCheck={false}
        ref={field.ref}
        value={text}
        onChange={(e) => {
          field.setText(e.target.value);
          update(withEdit(doc, edits, path, e.target.value === "" ? undefined : e.target.value));
        }}
        onBlur={field.reset}
      />
    </SettingsField>
  );
}
