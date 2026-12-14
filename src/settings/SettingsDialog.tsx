import { ACCENT_SWATCHES, isAccent } from "@bitplane/ui/accent";
import { useEffect, useState } from "react";
import { allHosts, daemonOf, hostId, hostLabel, hostLongLabel } from "../store/hosts";
import { closeSettings, loadHost, openSettings, pickAccent } from "../store/settings";
import { useStore } from "../store/store";
import { unknownKeys } from "./draft";
import { fileError, loadsNothing } from "./fileStatus";
import { HostPage, hostTone } from "./HostPage";
import styles from "./Settings.module.css";

/** cc's own settings, then one page per host; opened from the sidebar's gear or ⌘,. */
export function SettingsDialog() {
  const page = useStore((s) => s.settingsPage);
  const gateways = useStore((s) => s.gateways);
  const hosts = allHosts(gateways).map(({ host }) => ({
    id: hostId(host.key),
    label: hostLabel(gateways, host.key),
    long: hostLongLabel(gateways, host.key),
  }));
  const instance = useStore((s) => {
    const daemon = daemonOf(s, page);
    return daemon.kind === "connected" ? daemon.instance : null;
  });

  const shown = page !== null && page !== "cc" ? page : null;
  // Read on open, and again from the new instance a daemon restart brings.
  useEffect(() => {
    if (shown !== null && instance !== null) void loadHost(shown);
  }, [shown, instance]);

  if (page === null) return null;
  const current = hosts.find((host) => host.id === page);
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
          {hosts.map((host) => (
            <HostNavItem
              key={host.id}
              id={host.id}
              label={host.label}
              title={host.long}
              current={page === host.id}
            />
          ))}
        </nav>
        <div className={styles.pane}>
          {page === "cc" || !current ? (
            <CcPage />
          ) : (
            <HostPage id={current.id} label={current.long} />
          )}
        </div>
      </div>
    </div>
  );
}

function HostNavItem({
  id,
  label,
  title,
  current,
}: {
  id: string;
  label: string;
  title: string;
  current: boolean;
}) {
  const page = useStore((s) => s.hosts[id]);
  const daemon = useStore((s) => daemonOf(s, id));
  const tone = hostTone(page, daemon);
  return (
    <button
      type="button"
      title={title}
      aria-current={current ? "page" : undefined}
      onClick={() => openSettings(id)}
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
