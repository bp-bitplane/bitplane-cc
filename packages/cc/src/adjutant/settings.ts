import type { ComposerSetting } from "@bitplane/ui/patterns";
import type { AdjutantOptions, AdjutantSettings } from "../clients/adjutant";
import { models, NEVER_ASKS } from "./claude/options";
import type { Picked } from "./composing";

/** What the next message is sent with, to choose from what the agent reported. */
export function composerSettings(
  { models: reported, efforts: allEfforts, permissionModes }: AdjutantOptions,
  session: AdjutantSettings,
  picked: Picked,
  onPick: (picked: Picked) => void,
): ComposerSetting[] {
  const known = models(reported);
  const model = (picked.model === undefined ? session.model : picked.model) ?? null;
  const effort = (picked.effort === undefined ? session.effort : picked.effort) ?? null;
  const mode = picked.permissionMode ?? session.permissionMode ?? null;
  const effortsOf = (value: string | null) =>
    known.find((m) => m.value === value)?.efforts ?? allEfforts;
  const efforts = effortsOf(model);
  const settings = [
    choice("Model", model, [DEFAULT, ...known], (value) => {
      // The next model may not have the effort, and the daemon would refuse the message.
      const drop = effort !== null && !effortsOf(value).includes(effort);
      onPick({ ...picked, model: value, ...(drop && { effort: null }) });
    }),
    choice(
      "Reasoning effort",
      effort,
      [DEFAULT, ...efforts.map((value) => ({ value, label: capital(value) }))],
      (value) => onPick({ ...picked, effort: value }),
    ),
    {
      // Unknown only until the agent has started.
      ...choice(
        "Permission mode",
        mode,
        mode === null ? [DEFAULT, ...permissionModes] : permissionModes,
        (value) => value !== null && onPick({ ...picked, permissionMode: value }),
      ),
      warn: mode === NEVER_ASKS,
    },
  ];
  return efforts.length > 0 ? settings : settings.filter((s) => s.label !== "Reasoning effort");
}

interface Option {
  readonly value: string | null;
  readonly label: string;
}

// The select shows labels; a value that isn't on offer, such as a full model name, shows as it is.
function choice(
  label: string,
  value: string | null,
  options: readonly Option[],
  onChange: (value: string | null) => void,
): ComposerSetting {
  const all = options.some((option) => option.value === value)
    ? options
    : [...options, { value, label: String(value) }];
  return {
    label,
    value: all.find((option) => option.value === value)?.label ?? "",
    options: all.map((option) => option.label),
    onChange: (picked) => {
      const option = all.find((o) => o.label === picked);
      if (option) onChange(option.value);
    },
  };
}

const DEFAULT: Option = { value: null, label: "Default" };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
