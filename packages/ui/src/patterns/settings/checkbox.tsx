import { Field } from "@base-ui/react/field";
import type { ReactNode } from "react";
import { Checkbox } from "#components/checkbox";
import {
  EditedMark,
  SettingKey,
  type SettingKeys,
  useLocked,
  useSettingPath,
  Warnings,
} from "./parts";

/** A checkbox with its label inline; `children` (follow-up controls) line up with the label text. */
export function SettingsCheckbox({
  label,
  settingKey,
  description,
  info,
  warnings = [],
  error,
  edited = false,
  locked,
  checked,
  defaultChecked,
  onCheckedChange,
  children,
}: {
  label: string;
  settingKey?: SettingKeys;
  description?: ReactNode;
  /** An EffectInfo after the key: what's in effect now and after a restart. */
  info?: ReactNode;
  warnings?: string[];
  error?: string;
  edited?: boolean;
  locked?: boolean;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  children?: ReactNode;
}) {
  const disabled = useLocked(locked);
  const path = useSettingPath(settingKey);
  return (
    <div className="relative flex flex-col gap-1.5">
      <EditedMark edited={edited} />
      <Field.Root disabled={disabled} className="flex flex-col gap-0.5">
        <div className="flex items-baseline gap-1.5">
          <Field.Label className="flex items-center gap-2 data-disabled:text-muted-foreground">
            <Checkbox
              checked={checked}
              defaultChecked={defaultChecked}
              onCheckedChange={(next) => onCheckedChange?.(next)}
            />
            {label}
          </Field.Label>
          {path && <SettingKey>{path}</SettingKey>}
          {info}
        </div>
        {description && (
          <Field.Description className="m-0 pl-5.5 text-sm text-faint-foreground">
            {description}
          </Field.Description>
        )}
      </Field.Root>
      {children && (
        <div className="flex flex-col gap-1.5 pl-5.5" aria-disabled={disabled || undefined}>
          {children}
        </div>
      )}
      <Warnings warnings={warnings} />
      {error && <p className="m-0 text-sm text-destructive">{error}</p>}
    </div>
  );
}
