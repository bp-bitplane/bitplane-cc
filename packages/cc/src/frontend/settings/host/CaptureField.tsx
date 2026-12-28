import type { Resolved } from "@bitplane/protocol/schema";
import { Input } from "@bitplane/ui";
import { EffectInfo, EffectLines, SettingsCheckbox } from "@bitplane/ui/patterns";
import {
  CAPTURE_ENABLED,
  draftValue,
  isEdited,
  TIMEOUT_SECS,
  valueAt,
  withEdit,
  withoutEdit,
} from "../../../backend/settings/draft";
import { captureFailure } from "../settingsView";
import { effectTone, type FormProps, isInvalid, refusal, warningsAt } from "./fieldProps";
import { useFieldText } from "./useFieldText";

export function CaptureField({ form }: { form: FormProps }) {
  const { doc, edits, settings, locked, update } = form;
  const enabled = draftValue(doc, edits, CAPTURE_ENABLED);
  const timeout = draftValue(doc, edits, TIMEOUT_SECS);
  const on = enabled !== false;
  const shownTimeout = typeof timeout === "number" ? timeout : settings.next.capture.timeoutSecs;
  const timeoutField = useFieldText(String(shownTimeout));
  // Text that isn't whole seconds leaves the file's value in the draft until it is.
  const timeoutValid = wholeSeconds(timeoutField.text) !== undefined;
  const edited = isEdited(edits, CAPTURE_ENABLED) || isEdited(edits, TIMEOUT_SECS);
  const warnings = edited ? [] : warningsAt(settings, ["capture"]);
  const failed = captureFailure(settings.effective);
  const describe = (r: Resolved) =>
    !r.capture.enabled ? "off" : `on, giving up after ${r.capture.timeoutSecs}s`;
  const now = failed ? "failed — using the daemon's own environment" : describe(settings.effective);
  const after = describe(settings.next);
  return (
    <SettingsCheckbox
      label="Start sessions from my login shell's environment"
      settingKey={["enabled", "timeout_secs"]}
      edited={edited}
      checked={on}
      onCheckedChange={(checked) =>
        update(
          withEdit(
            doc,
            edits,
            CAPTURE_ENABLED,
            checked && valueAt(doc, CAPTURE_ENABLED) === undefined ? undefined : checked,
          ),
        )
      }
      info={
        <EffectInfo
          label="capture: what's in effect"
          tone={effectTone({
            warn: warnings.length > 0 || failed !== null,
            pending: !edited && now !== after,
          })}
        >
          <EffectLines
            now={now}
            next={after}
            unsaved={edited}
            warnings={failed ? [failed, ...warnings] : warnings}
          />
        </EffectInfo>
      }
      warnings={timeoutValid ? [] : [TIMEOUT_REJECTED]}
      error={refusal(form, CAPTURE_ENABLED, TIMEOUT_SECS)}
    >
      <div className="flex items-center gap-1.5">
        Give up after
        <Input
          type="number"
          aria-label="Capture timeout in seconds"
          min={1}
          max={120}
          className="w-16"
          disabled={locked || !on}
          value={timeoutField.text}
          ref={timeoutField.ref}
          aria-invalid={!timeoutValid || isInvalid(form, TIMEOUT_SECS) || undefined}
          onChange={(e) => {
            timeoutField.setText(e.target.value);
            const secs = wholeSeconds(e.target.value);
            update(
              secs === undefined
                ? withoutEdit(edits, TIMEOUT_SECS)
                : withEdit(doc, edits, TIMEOUT_SECS, secs),
            );
          }}
          onBlur={timeoutField.reset}
        />
        seconds
      </div>
    </SettingsCheckbox>
  );
}

const TIMEOUT_REJECTED = "The timeout is a whole number of seconds; it isn't changed.";

function wholeSeconds(text: string): number | undefined {
  const secs = Number(text);
  return text.trim() !== "" && Number.isInteger(secs) ? secs : undefined;
}
