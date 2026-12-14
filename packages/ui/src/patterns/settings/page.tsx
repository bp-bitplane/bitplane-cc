import type { ReactNode } from "react";
import { SettingKey, SettingsLockContext } from "./parts";

/**
 * One Settings page: title and file, the status card, notices, then fields and sections on one
 * left edge. `locked` disables every setting on it; `footer` sticks to the bottom.
 */
export function SettingsPage({
  title,
  path,
  status,
  notices,
  footer,
  locked = false,
  children,
}: {
  title: string;
  path?: string;
  status?: ReactNode;
  notices?: ReactNode;
  footer?: ReactNode;
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <SettingsLockContext.Provider value={locked}>
      <div className="flex flex-1 flex-col gap-3">
        <h2 className="m-0 flex items-baseline gap-1.5 text-lg font-bold">
          {title}
          {path && <SettingKey>{path}</SettingKey>}
        </h2>
        {status}
        {notices}
        <div className="flex flex-col gap-4 pb-6 [&>fieldset:not(:first-child)]:mt-4">
          {children}
        </div>
        {footer && (
          <div className="sticky bottom-0 -mx-6 mt-auto border-t bg-panel px-6 py-3">{footer}</div>
        )}
      </div>
    </SettingsLockContext.Provider>
  );
}
