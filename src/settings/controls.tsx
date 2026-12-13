import { type ReactNode, useRef, useState } from "react";
import styles from "./Settings.module.css";

/** Plain text until clicked; Enter or blur commits, Esc cancels. */
export function InlineCell({
  text,
  label,
  onCommit,
  disabled,
  empty,
  transform,
}: {
  text: string;
  label: string;
  onCommit: (value: string) => void;
  disabled?: boolean;
  empty?: string;
  transform?: (value: string) => string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const cancelled = useRef(false);
  if (editing === null) {
    return (
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        className={`${styles.cellText} ${styles.mono}`}
        data-empty={!text}
        onClick={() => {
          cancelled.current = false;
          setEditing(text);
        }}
      >
        {text || empty || " "}
      </button>
    );
  }
  return (
    <input
      // biome-ignore lint/a11y/noAutofocus: the click that opened the cell means to type in it
      autoFocus
      aria-label={label}
      className={`${styles.cellInput} ${styles.mono}`}
      value={editing}
      onChange={(e) => setEditing(transform ? transform(e.target.value) : e.target.value)}
      onBlur={() => {
        if (!cancelled.current) onCommit(editing);
        setEditing(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          cancelled.current = true;
          setEditing(null);
        }
      }}
    />
  );
}

export type InfoTone = "warn" | "pending";

/** ⓘ that shows what's in effect on hover and pins it on click; ⚠ for a warning. */
export function Info({
  label,
  tone,
  children,
}: {
  label: string;
  tone?: InfoTone;
  children: ReactNode;
}) {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover only previews what a click on the button pins
    <span
      className={styles.info}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        className={styles.infoButton}
        data-tone={tone}
        aria-pressed={pinned}
        aria-label={label}
        onClick={() => setPinned(!pinned)}
      >
        {tone === "warn" ? "⚠" : "ⓘ"}
      </button>
      {(hover || pinned) && (
        <span className={styles.infoPopup} role="tooltip">
          {children}
        </span>
      )}
    </span>
  );
}

/** "In effect now", "After restart" when it differs, "Unsaved", then the warnings. */
export function EffectLines({
  now,
  next,
  unsaved,
  warnings = [],
}: {
  now: string;
  next?: string;
  unsaved?: boolean;
  warnings?: string[];
}) {
  return (
    <>
      <span className={styles.infoKey}>In effect now</span>
      <span className={styles.mono}>{now}</span>
      {next !== undefined && next !== now && (
        <>
          <span className={styles.infoKey}>After restart</span>
          <span className={`${styles.mono} ${styles.nextValue}`}>{next}</span>
        </>
      )}
      {unsaved && <span className="muted">Unsaved — Save, then restart the daemon.</span>}
      {warnings.map((warning) => (
        <span key={warning} className={styles.warnText}>
          ⚠ {warning}
        </span>
      ))}
    </>
  );
}
