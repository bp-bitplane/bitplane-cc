import { Fieldset } from "@base-ui/react/fieldset";
import { type ReactNode, useContext } from "react";
import { cn } from "#lib/cn";
import { joinPath, SettingKey, SettingsTableContext, useLocked } from "./parts";

/**
 * A titled group of settings; `nested` makes it a subgroup of the section it sits in. `settingKey`
 * is its TOML table, relative to the enclosing section's.
 */
export function SettingsSection({
  title,
  settingKey,
  description,
  nested = false,
  locked,
  children,
}: {
  title: string;
  settingKey?: string;
  description?: ReactNode;
  nested?: boolean;
  locked?: boolean;
  children: ReactNode;
}) {
  const parent = useContext(SettingsTableContext);
  const table = settingKey === undefined ? parent : joinPath(parent, settingKey);
  return (
    <Fieldset.Root
      disabled={useLocked(locked)}
      className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
    >
      <div className="flex flex-col gap-0.5">
        <Fieldset.Legend
          className={cn(
            "flex items-baseline gap-2 font-semibold",
            nested ? "text-base text-muted-foreground" : "text-lg",
          )}
        >
          {title}
          {settingKey !== undefined && <SettingKey>[{table}]</SettingKey>}
        </Fieldset.Legend>
        {description && <p className="m-0 text-sm text-faint-foreground">{description}</p>}
      </div>
      <SettingsTableContext.Provider value={table}>{children}</SettingsTableContext.Provider>
    </Fieldset.Root>
  );
}
