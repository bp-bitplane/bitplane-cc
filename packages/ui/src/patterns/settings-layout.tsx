import type { ReactNode } from "react";
import { cn } from "#lib/cn";
import { ACCENT_SWATCHES, DEFAULT_ACCENT } from "../accent";
import type { Tone } from "./tone";

export interface SettingsHost {
  id: string;
  label: string;
  /** `<host> · via <gateway>`. */
  title?: string;
  tone?: Extract<Tone, "pending" | "destructive">;
}

/** The Settings dialog body: the page nav (cc, then the Hosts group) beside the open page. */
export function SettingsLayout({
  hosts,
  current,
  onSelect,
  children,
  className,
}: {
  hosts: SettingsHost[];
  current: string;
  onSelect?: (page: string) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex h-[82vh] min-h-0 w-230 max-w-[92vw]", className)}>
      <nav
        aria-label="Settings pages"
        className="flex w-48 flex-none flex-col gap-0.5 border-r px-1.5 py-3"
      >
        <div className="px-3 pt-1 pb-3 font-bold">Settings</div>
        <NavItem current={current === "cc"} onClick={() => onSelect?.("cc")}>
          cc
        </NavItem>
        <div className="px-3 pt-3 pb-1 text-xs tracking-wider text-faint-foreground uppercase">
          Hosts
        </div>
        {hosts.map((host) => (
          <NavItem
            key={host.id}
            title={host.title}
            current={current === host.id}
            onClick={() => onSelect?.(host.id)}
          >
            {host.label}
            {host.tone && (
              <span
                role="img"
                aria-label={
                  host.tone === "destructive" ? "settings problem" : "saved settings not in effect"
                }
                className={cn(
                  "ml-auto size-1.75 rounded-full",
                  host.tone === "destructive" ? "bg-destructive" : "bg-warning",
                )}
              />
            )}
          </NavItem>
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col overflow-auto px-6 pt-4 select-text">
        {children}
      </div>
    </div>
  );
}

/** A Settings page title with the file it edits. */
export function SettingsPageTitle({ title, path }: { title: string; path?: string }) {
  return (
    <h2 className="m-0 mb-3 text-lg font-bold">
      {title}
      {path && <PathHint>{path}</PathHint>}
    </h2>
  );
}

/** One setting: its label and key, the control, warnings and help. `edited` marks an unsaved value. */
export function SettingsField({
  label,
  settingKey,
  help,
  warnings = [],
  error,
  edited = false,
  locked = false,
  children,
}: {
  label: string;
  settingKey?: string;
  help?: ReactNode;
  warnings?: string[];
  error?: string;
  edited?: boolean;
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 border-l-2 border-transparent py-2 pl-3",
        edited && "border-primary",
        locked && "opacity-45",
      )}
    >
      <div className="font-semibold">
        {label}
        {settingKey && <PathHint>{settingKey}</PathHint>}
      </div>
      {children}
      {warnings.map((warning) => (
        <div key={warning} className="text-xs text-warning">
          ⚠ {warning}
        </div>
      ))}
      {error && <div className="text-sm text-destructive">{error}</div>}
      {help && <p className="m-0 text-sm text-faint-foreground">{help}</p>}
    </div>
  );
}

/** A titled group of settings; `sub` nests it under the section above. */
export function SettingsSection({
  title,
  settingKey,
  help,
  sub = false,
  children,
}: {
  title: string;
  settingKey?: string;
  help?: ReactNode;
  sub?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={sub ? "mt-3 pl-3" : "mt-4"}>
      <h3
        className={cn(
          "m-0 mb-2 flex items-baseline gap-2 font-semibold",
          sub ? "text-base text-muted-foreground" : "text-lg",
        )}
      >
        {title}
        {settingKey && (
          <code className="font-mono text-xs font-normal text-faint-foreground">{settingKey}</code>
        )}
      </h3>
      {help && <p className="-mt-1 mb-2 text-sm text-faint-foreground">{help}</p>}
      {children}
    </section>
  );
}

/** A note at the top of a Settings page: the file is invalid, or saved values wait for a restart. */
export function SettingsNotice({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div
      role="note"
      className={cn(
        "mb-3 rounded-lg border px-3 py-2 leading-relaxed",
        tone === "destructive" && "border-destructive-border bg-destructive-bg",
        tone === "warning" && "border-warning-border bg-warning-bg",
        tone === "pending" && "border-primary bg-primary-soft",
      )}
    >
      {children}
    </div>
  );
}

/** The accent swatches (default first) and a hex field, as on the Settings cc page. */
export function AccentPicker({
  value,
  defaultAccent = DEFAULT_ACCENT,
  disabled = false,
  onChange,
}: {
  value: string;
  defaultAccent?: string;
  disabled?: boolean;
  onChange?: (hex: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {[defaultAccent, ...ACCENT_SWATCHES].map((swatch) => (
        <button
          type="button"
          key={swatch}
          aria-label={`Accent ${swatch}`}
          aria-pressed={swatch === value.toLowerCase()}
          disabled={disabled}
          onClick={() => onChange?.(swatch)}
          style={{ background: swatch }}
          className="size-5.5 cursor-pointer rounded-full outline-offset-2 disabled:cursor-default disabled:opacity-30 aria-pressed:outline-2 aria-pressed:outline-foreground"
        />
      ))}
      <input
        aria-label="Accent hex"
        disabled={disabled}
        defaultValue={value}
        key={value}
        onBlur={(e) => onChange?.(e.target.value.trim())}
        className="h-7 w-22.5 rounded-sm border border-input bg-background px-2 font-mono text-sm outline-none select-text focus:border-primary disabled:opacity-30"
      />
    </div>
  );
}

function NavItem({
  title,
  current,
  onClick,
  children,
}: {
  title?: string;
  current: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-current={current ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-left hover:bg-accent",
        current && "bg-primary-soft text-primary-text hover:bg-primary-soft",
      )}
    >
      {children}
    </button>
  );
}

function PathHint({ children }: { children: ReactNode }) {
  return (
    <span className="ml-1.5 font-mono text-xs font-normal text-faint-foreground">{children}</span>
  );
}
