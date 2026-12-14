import { Field } from "@base-ui/react/field";
import type { ReactNode } from "react";
import { cn } from "#lib/cn";
import {
  EditedMark,
  SettingKey,
  type SettingKeys,
  useLocked,
  useSettingPath,
  Warnings,
} from "./parts";

export type SettingsWidth = "xs" | "sm" | "md" | "full";

/** One setting: label and key, description, the control at `width`, then warnings and error. */
export function SettingsField({
  label,
  settingKey,
  description,
  info,
  warnings = [],
  error,
  edited = false,
  locked,
  width = "md",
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
  width?: SettingsWidth;
  children: ReactNode;
}) {
  const path = useSettingPath(settingKey);
  return (
    <Field.Root
      disabled={useLocked(locked)}
      invalid={error !== undefined}
      className="relative flex flex-col gap-1.5"
    >
      <EditedMark edited={edited} />
      <div className="flex flex-col gap-0.5">
        <div className="flex items-baseline gap-1.5">
          <Field.Label className="font-semibold data-disabled:text-muted-foreground">
            {label}
          </Field.Label>
          {path && <SettingKey>{path}</SettingKey>}
          {info}
        </div>
        {description && (
          <Field.Description className="m-0 text-sm text-faint-foreground">
            {description}
          </Field.Description>
        )}
      </div>
      <div className={cn("max-w-full", WIDTH[width])}>{children}</div>
      <Warnings warnings={warnings} />
      {error && (
        <Field.Error match className="text-sm text-destructive">
          {error}
        </Field.Error>
      )}
    </Field.Root>
  );
}

const WIDTH: Record<SettingsWidth, string> = {
  xs: "w-16",
  sm: "w-60",
  md: "w-100",
  full: "w-full",
};
