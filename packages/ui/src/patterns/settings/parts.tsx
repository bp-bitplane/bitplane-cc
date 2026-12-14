import { createContext, type ReactNode, useContext } from "react";
import { cn } from "#lib/cn";

export const SettingsLockContext = createContext(false);

/** The TOML table the enclosing section stands for; keys below it are relative to it. */
export const SettingsTableContext = createContext("");

export type SettingKeys = string | string[];

/** Absolute dotted TOML paths of `keys`, relative to the enclosing section. */
export function useSettingPath(keys: SettingKeys | undefined): string | undefined {
  const table = useContext(SettingsTableContext);
  if (keys === undefined) return undefined;
  return (Array.isArray(keys) ? keys : [keys])
    .map((key) => `[${joinPath(table, key)}]`)
    .join(" · ");
}

export function joinPath(table: string, key: string): string {
  return table === "" ? key : `${table}.${key}`;
}

export function useLocked(locked: boolean | undefined): boolean {
  const pageLocked = useContext(SettingsLockContext);
  return locked ?? pageLocked;
}

/** The TOML path a setting is stored under. */
export function SettingKey({ children }: { children: ReactNode }) {
  return <code className="font-mono text-xs font-normal text-faint-foreground">{children}</code>;
}

/** Sits in the gutter left of the content edge, so marking a setting edited never moves it. */
export function EditedMark({ edited }: { edited: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute top-0 bottom-0 -left-3 w-0.5 rounded-full",
        edited ? "bg-primary" : "hidden",
      )}
    />
  );
}

export function Warnings({ warnings }: { warnings: string[] }) {
  return warnings.map((warning) => (
    <p key={warning} className="m-0 text-xs text-warning">
      ⚠ {warning}
    </p>
  ));
}
