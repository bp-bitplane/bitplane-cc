import { useEffect, useState } from "react";
import { closeSettings, LOCAL_HOST, loadHost, openSettings, pickAccent } from "../store/settings";
import { useStore } from "../store/store";
import { ACCENT_SWATCHES, isAccent } from "./accent";
import { unknownKeys } from "./draft";
import { fileError, loadsNothing } from "./fileStatus";
import { HostPage, hostTone } from "./HostPage";
import styles from "./Settings.module.css";

/** cc's own settings, then one page per host; opened from the sidebar's gear or ⌘,. */
export function SettingsDialog() {
  const page = useStore((s) => s.settingsPage);
  const instance = useStore((s) => (s.daemon.kind === "connected" ? s.daemon.instance : null));
  const host = useStore((s) => s.hosts[LOCAL_HOST]);
  const label = host?.info?.host ?? "This computer";
  const daemon = useStore((s) => s.daemon);
  const tone = hostTone(host, daemon);

  const open = page !== null;
  // Read on open, and again from the new instance a daemon restart brings.
  useEffect(() => {
    if (open && instance !== null) void loadHost(LOCAL_HOST);
  }, [open, instance]);

  if (page === null) return null;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking the backdrop dismisses
    <div
      className={styles.overlay}
      onMouseDown={(e) => e.target === e.currentTarget && closeSettings()}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            closeSettings();
          }
        }}
      >
        <nav className={styles.nav} aria-label="Settings pages">
          <div className={styles.navHead}>Settings</div>
          <button
            type="button"
            aria-current={page === "cc" ? "page" : undefined}
            onClick={() => openSettings("cc")}
          >
            cc
          </button>
          <div className={styles.navGroup}>Hosts</div>
          <button
            type="button"
            aria-current={page === LOCAL_HOST ? "page" : undefined}
            onClick={() => openSettings(LOCAL_HOST)}
          >
            {label}
            {tone && (
              <span
                className={styles.dot}
                data-tone={tone}
                role="img"
                aria-label={tone === "error" ? "settings problem" : "saved settings not in effect"}
              />
            )}
          </button>
        </nav>
        <div className={styles.pane}>
          {page === "cc" ? <CcPage /> : <HostPage id={LOCAL_HOST} label={label} />}
        </div>
      </div>
    </div>
  );
}

function CcPage() {
  const cc = useStore((s) => s.cc);
  const error = useStore((s) => s.ccError);
  if (!cc) return <h2>cc</h2>;
  const status = cc.file.status;
  const problem = fileError(status, cc.path, "cc");
  const locked = problem !== null;
  const others = unknownKeys(cc.file.document).filter(({ key }) => key !== "accent");
  return (
    <>
      <h2>
        cc <span className={styles.pathHint}>{cc.path}</span>
      </h2>
      {problem && (
        <div className={styles.notice} data-tone="error" role="note">
          <b>{problem}</b>. cc is using its defaults
          {loadsNothing(status) && status.invalid && "; fix the file by hand"}. Editing is locked.
        </div>
      )}
      <div className={styles.field}>
        <div className={styles.fieldHead}>
          Accent colour <span className={styles.pathHint}>accent</span>
        </div>
        <AccentPicker accent={cc.accent} defaultAccent={cc.defaultAccent} disabled={locked} />
        {cc.warnings.map((warning) => (
          <div key={warning.message} className={styles.warnText}>
            ⚠ {warning.message}
          </div>
        ))}
        {error && <div className={styles.errText}>{error}</div>}
        <p className={styles.fieldHelp}>
          Applied and saved at once. Edits made to the file by hand apply the next time cc starts.
        </p>
      </div>
      {others.length > 0 && (
        <section className={styles.section} aria-label="Other keys">
          <h3 className={styles.sectionHead}>Other keys</h3>
          <p className={styles.help}>
            Set in the file, not editable here: this cc doesn't know them.
          </p>
          {others.map(({ key, value }) => (
            <div key={key} className={styles.other}>
              {key} = {value}
            </div>
          ))}
        </section>
      )}
    </>
  );
}

function AccentPicker({
  accent,
  defaultAccent,
  disabled,
}: {
  accent: string;
  defaultAccent: string;
  disabled: boolean;
}) {
  const [text, setText] = useState(accent);
  useEffect(() => setText(accent), [accent]);
  const commit = () => {
    if (isAccent(text) && text.toLowerCase() !== accent) void pickAccent(text.toLowerCase());
    else setText(accent);
  };
  return (
    <div className={styles.accentRow}>
      {[defaultAccent, ...ACCENT_SWATCHES].map((swatch) => (
        <button
          type="button"
          key={swatch}
          aria-label={`Accent ${swatch}`}
          aria-pressed={swatch === accent}
          disabled={disabled}
          className={styles.swatch}
          style={{ background: swatch }}
          onClick={() => void pickAccent(swatch)}
        />
      ))}
      <input
        className={styles.mono}
        aria-label="Accent hex"
        style={{ width: 90 }}
        disabled={disabled}
        value={text}
        onChange={(e) => setText(e.target.value.trim())}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
    </div>
  );
}
