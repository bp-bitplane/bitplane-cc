import { BehindMark } from "@bitplane/ui/patterns";
import { Bug, RotateCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { commands, type DaemonStatus, type Resolved, type Settings } from "../ipc";
import { daemonOf, findHost, USER_RUN_HINT, updateAvailable } from "../store/hosts";
import { hostIdOfPlane } from "../store/selectors";
import {
  busySessions,
  discardEdits,
  dismissRestartError,
  requestDaemonRestart,
  saveEdits,
  setEdits,
} from "../store/settings";
import { openDaemonInfo, type HostPage as Page, useStore } from "../store/store";
import { EffectLines, Info, type InfoTone, InlineCell } from "./controls";
import {
  AGENT_ENV,
  CAPTURE_ENABLED,
  COMMAND,
  draftValue,
  type Edits,
  ENV,
  envMap,
  envRows,
  isEdited,
  type Path,
  renameEnv,
  SHELL,
  TIMEOUT_SECS,
  tomlText,
  toOps,
  unknownKeys,
  valueAt,
  withEdit,
} from "./draft";
import { fileError, loadsNothing } from "./fileStatus";
import styles from "./Settings.module.css";

export function captureFailure(resolved: Resolved): string | null {
  const status = resolved.capture.status;
  return typeof status === "object" ? status.failed : null;
}

/**
 * Red: the file doesn't load or the capture failed, known from `hello` before
 * `settings.get` answers; amber: saved, not in effect.
 */
export function hostTone(page: Page | undefined, daemon: DaemonStatus): "error" | "pending" | null {
  const settings = page?.settings;
  const hello = daemon.kind === "connected" ? daemon.settings : null;
  if (
    hello?.error ||
    hello?.captureError ||
    (settings &&
      (loadsNothing(settings.file.status) ||
        loadsNothing(settings.loaded.status) ||
        captureFailure(settings.effective)))
  ) {
    return "error";
  }
  return settings?.pendingRestart ? "pending" : null;
}

export function HostPage({ id, label }: { id: string; label: string }) {
  const page = useStore((s) => s.hosts[id]);
  const settings = page?.settings;
  return (
    <>
      <h2>{label}</h2>
      <DaemonCard id={id} page={page} />
      {settings ? (
        <HostForm id={id} page={page} settings={settings} />
      ) : (
        page?.loadError && (
          <div className={styles.notice} data-tone="error">
            Couldn't read the settings: {page.loadError}
          </div>
        )
      )}
    </>
  );
}

function DaemonCard({ id, page }: { id: string; page: Page | undefined }) {
  const daemon = useStore((s) => daemonOf(s, id));
  const host = useStore((s) => findHost(s.gateways, id)?.host);
  const { running, busy } = useSessionCounts(id);
  const restartError = useStore((s) => (s.restartError?.host === id ? s.restartError : null));
  const updateVersion = useStore((s) => updateAvailable(s, id));
  const settings = page?.settings;
  const pending = settings?.pendingRestart ?? false;
  const userRun = host?.run === "user";
  const startedAt = page?.info?.startedAt ?? null;
  const where = userRun ? "run on the host" : host?.onThisMachine ? "local" : "remote";
  const summary =
    daemon.kind === "connected"
      ? [`v${daemon.version}`, startedAt !== null && `up ${uptime(startedAt)}`, where]
          .filter(Boolean)
          .join(" · ")
      : daemon.kind === "restarting"
        ? "Restarting…"
        : daemon.kind === "connecting"
          ? "Connecting…"
          : daemon.daemonRestart
            ? "Restart failed"
            : "Not running";
  const state = settings ? settingsState(settings) : null;
  return (
    <section className={styles.card} aria-label="Session daemon">
      <div className={styles.cardTop}>
        <span className={styles.statusDot} data-state={daemon.kind} />
        <b>Session daemon</b>
        <span className="muted">{summary}</span>
        {updateVersion && <BehindMark version={updateVersion} />}
        <span className={styles.spacer} />
        <button
          type="button"
          className={styles.cardIcon}
          title="Session daemon info"
          aria-label="Session daemon info"
          onClick={() => void openDaemonInfo(id)}
        >
          <Bug size={14} />
        </button>
        {!userRun && updateVersion && (
          <button
            type="button"
            className={styles.cardButton}
            disabled={daemon.kind !== "connected"}
            title={`Restart on ${updateVersion}`}
            onClick={() => void requestDaemonRestart(id, true)}
          >
            Update
          </button>
        )}
        {!userRun && !updateVersion && (
          <button
            type="button"
            className={styles.cardIcon}
            data-attention={pending}
            disabled={daemon.kind !== "connected"}
            title={pending ? "Restart the daemon to apply saved settings" : "Restart the daemon"}
            aria-label="Restart daemon"
            onClick={() => void requestDaemonRestart(id)}
          >
            <RotateCw size={14} />
          </button>
        )}
      </div>
      {userRun && <p className={styles.cardHint}>{USER_RUN_HINT}</p>}
      {updateVersion && <p className={styles.cardHint}>Update available: {updateVersion}</p>}
      <dl className={styles.facts}>
        <div>
          <dt>Sessions</dt>
          <dd>
            {running} running{busy ? `, ${busy} busy` : ""}
          </dd>
        </div>
        {state && (
          <div>
            <dt>Settings</dt>
            <dd data-state={state.tone}>{state.text}</dd>
          </div>
        )}
        {settings && (
          <div>
            <dt>File</dt>
            <dd className={styles.mono}>{settings.path}</dd>
          </div>
        )}
      </dl>
      {daemon.kind === "failed" && daemon.daemonRestart && (
        <p className={styles.cardError}>
          Restart failed: {daemon.message}
          {daemon.log && <> Log: {daemon.log}</>}
        </p>
      )}
      {restartError && daemon.kind === "connected" && daemon.instance === restartError.instance && (
        <p className={styles.cardError}>
          Couldn't restart the session daemon: {restartError.message}
          <button
            type="button"
            className={styles.cardIcon}
            aria-label="Dismiss"
            onClick={dismissRestartError}
          >
            <X size={13} />
          </button>
        </p>
      )}
    </section>
  );
}

function HostForm({ id, page, settings }: { id: string; page: Page; settings: Settings }) {
  const doc = settings.file.document;
  const { edits } = page;
  const ops = toOps(edits);
  const fileProblem = fileError(settings.file.status, settings.path, "daemon");
  const locked = fileProblem !== null;
  const capture = captureFailure(settings.effective);
  const update = (next: Edits) => setEdits(id, next);
  const form: FormProps = { doc, edits, settings, locked, update };
  const others = unknownKeys(doc);
  return (
    <>
      {fileProblem && (
        <div className={styles.notice} data-tone="error" role="note">
          <b>{fileProblem}</b>.{" "}
          {loadsNothing(settings.file.status) &&
            settings.file.status.invalid &&
            "The daemon is running with no settings. Fix the file by hand."}{" "}
          Editing is locked.
        </div>
      )}
      {capture && (
        <div className={styles.notice} data-tone="warn" role="note">
          Sessions are using the daemon's own environment: {capture}. See <code>[capture]</code>{" "}
          below.
        </div>
      )}
      {page.conflict && (
        <div className={styles.notice} data-tone="warn" role="note">
          The file changed on disk since you opened it. Reloaded; your unsaved edits are kept where
          they don't clash — review and save again.
        </div>
      )}
      {settings.pendingRestart && (
        <div className={styles.notice} data-tone="pending" role="note">
          Saved, not in effect yet — restart the daemon (↻ above) to apply.
        </div>
      )}
      <div className={locked ? styles.locked : undefined}>
        <section className={styles.section} aria-label="Environment">
          <h3 className={styles.sectionHead}>
            Environment <code>[env]</code>
          </h3>
          <p className={styles.help}>
            Added to every session's environment and to what the daemon runs itself (<code>bp</code>
            , <code>git</code>), on top of the login-shell environment. <code>${"{VAR}"}</code>{" "}
            reads the value from below, <code>VAR = false</code> removes the variable,{" "}
            <code>$$</code> is a literal <code>$</code>. Regular terminals get it before your shell
            profile runs.
          </p>
          <EnvTable
            form={form}
            table={ENV}
            effective={settings.effective.env}
            next={settings.next.env}
          />
        </section>

        <section className={styles.section} aria-label="Terminal">
          <h3 className={styles.sectionHead}>
            Terminal <code>[terminal]</code>
          </h3>
          <p className={styles.help}>
            Regular terminals start as login shells (<code>-l</code>); the login-shell capture uses
            the same shell. Claude terminals don't use a shell.
          </p>
          <TextField
            form={form}
            path={SHELL}
            title="Shell"
            placeholder="Default: $SHELL, else your account's shell, else /bin/sh"
            describe={(r) =>
              `${r.shell.path} (${r.shell.source === "setting" ? "set here" : "default"})`
            }
          >
            <p className={styles.fieldHelp}>An absolute path; leave empty for the default.</p>
          </TextField>
        </section>

        <section className={styles.section} aria-label="Login-shell environment">
          <h3 className={styles.sectionHead}>
            Login-shell environment <code>[capture]</code>
          </h3>
          <CaptureField form={form} />
        </section>

        <section className={styles.section} aria-label="Claude terminals">
          <h3 className={styles.sectionHead}>
            Claude terminals <code>[agent.claude]</code>
          </h3>
          <CommandField form={form} />
          <section
            className={styles.section}
            data-sub="true"
            aria-label="Claude terminal environment"
          >
            <h3 className={styles.sectionHead}>
              Environment for Claude terminals, on top of [env] <code>[agent.claude.env]</code>
            </h3>
            <EnvTable
              form={form}
              table={AGENT_ENV}
              effective={settings.effective.agentClaudeEnv}
              next={settings.next.agentClaudeEnv}
            />
          </section>
        </section>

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
      </div>
      <div className={styles.saveBar} data-dirty={ops.length > 0}>
        {page.saveError && <span className={styles.errText}>{page.saveError}</span>}
        <span className="muted">
          {ops.length === 0
            ? "No unsaved changes"
            : `${ops.length} unsaved change${ops.length === 1 ? "" : "s"}`}
        </span>
        <button type="button" disabled={ops.length === 0} onClick={() => discardEdits(id)}>
          Discard
        </button>
        <button
          type="button"
          className="primary"
          disabled={ops.length === 0 || locked || page.saving}
          onClick={() => void saveEdits(id)}
        >
          Save
        </button>
      </div>
    </>
  );
}

interface FormProps {
  doc: unknown;
  edits: Edits;
  settings: Settings;
  locked: boolean;
  update: (edits: Edits) => void;
}

function EnvTable({
  form,
  table,
  effective,
  next,
}: {
  form: FormProps;
  table: Path;
  effective: Record<string, string | null>;
  next: Record<string, string | null>;
}) {
  const { doc, edits, settings, locked, update } = form;
  const name = table.join(".");
  return (
    <table className={styles.table} aria-label={`[${name}]`}>
      <thead>
        <tr>
          <th style={{ width: "32%" }}>Variable</th>
          <th>Value</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {envRows(doc, edits, table).map((row) => {
          const path = [...table, row.name];
          const warnings = row.edited ? [] : warningsAt(settings, path);
          const now = effective[row.name];
          const after = next[row.name];
          const pending = !row.edited && JSON.stringify(now) !== JSON.stringify(after);
          const tone: InfoTone | undefined = warnings.length
            ? "warn"
            : pending
              ? "pending"
              : undefined;
          return (
            <tr key={row.name} data-edited={row.edited}>
              <td>
                <InlineCell
                  text={row.name}
                  label={`${row.name} name`}
                  disabled={locked}
                  transform={(x) => x.trim()}
                  onCommit={(to) =>
                    to && to !== row.name && update(renameEnv(doc, edits, table, row.name, to))
                  }
                />
              </td>
              <td>
                {row.value === false ? (
                  <span className={styles.unsetText}>unset</span>
                ) : (
                  <InlineCell
                    text={typeof row.value === "string" ? row.value : tomlText(row.value)}
                    label={`${row.name} value`}
                    disabled={locked}
                    empty='""'
                    onCommit={(value) => update(withEdit(doc, edits, path, value))}
                  />
                )}
              </td>
              <td className={styles.rowActions}>
                <Info label={`${row.name}: what's in effect`} tone={tone}>
                  <EffectLines
                    now={show(now)}
                    next={show(after)}
                    unsaved={row.edited}
                    warnings={warnings}
                  />
                </Info>
                {!locked && (
                  <>
                    <button
                      type="button"
                      title={row.value === false ? "Set a value instead" : "Unset (VAR = false)"}
                      onClick={() =>
                        update(withEdit(doc, edits, path, row.value === false ? "" : false))
                      }
                    >
                      {row.value === false ? "set" : "unset"}
                    </button>
                    <button
                      type="button"
                      title="Remove from the file"
                      aria-label={`Remove ${row.name}`}
                      onClick={() => update(withEdit(doc, edits, path, undefined))}
                    >
                      ✕
                    </button>
                  </>
                )}
              </td>
            </tr>
          );
        })}
        {!locked && (
          <tr>
            <td colSpan={3}>
              <InlineCell
                text=""
                label={`Add a variable to [${name}]`}
                empty="+ Add variable"
                transform={(x) => x.trim()}
                onCommit={(added) =>
                  added &&
                  draftValue(doc, edits, [...table, added]) === undefined &&
                  update(withEdit(doc, edits, [...table, added], ""))
                }
              />
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function TextField({
  form,
  path,
  title,
  placeholder,
  describe,
  warning,
  children,
}: {
  form: FormProps;
  path: Path;
  title: string;
  placeholder: string;
  describe: (resolved: Resolved) => string;
  warning?: (value: string) => string | null;
  children?: React.ReactNode;
}) {
  const { doc, edits, settings, locked, update } = form;
  const value = draftValue(doc, edits, path);
  const text = typeof value === "string" ? value : "";
  const edited = isEdited(edits, path);
  const warnings = edited ? [] : warningsAt(settings, path);
  const now = describe(settings.effective);
  const after = describe(settings.next);
  const tone = warnings.length ? "warn" : !edited && now !== after ? "pending" : undefined;
  const key = path[path.length - 1];
  const fieldWarning = text && warning ? warning(text) : null;
  return (
    <div className={styles.field} data-edited={edited}>
      <div className={styles.fieldHead}>
        {title} <span className={styles.pathHint}>{key}</span>
        <Info label={`${key}: what's in effect`} tone={tone}>
          <EffectLines now={now} next={after} unsaved={edited} warnings={warnings} />
        </Info>
      </div>
      <input
        className={styles.mono}
        aria-label={title}
        disabled={locked}
        placeholder={placeholder}
        value={text}
        onChange={(e) =>
          update(withEdit(doc, edits, path, e.target.value === "" ? undefined : e.target.value))
        }
      />
      {fieldWarning && <div className={styles.warnText}>{fieldWarning}</div>}
      {children}
    </div>
  );
}

function CaptureField({ form }: { form: FormProps }) {
  const { doc, edits, settings, locked, update } = form;
  const enabled = draftValue(doc, edits, CAPTURE_ENABLED);
  const timeout = draftValue(doc, edits, TIMEOUT_SECS);
  const on = enabled !== false;
  const shownTimeout = typeof timeout === "number" ? timeout : settings.next.capture.timeoutSecs;
  const [timeoutText, setTimeoutText] = useState(String(shownTimeout));
  useEffect(() => setTimeoutText(String(shownTimeout)), [shownTimeout]);
  const edited = isEdited(edits, CAPTURE_ENABLED) || isEdited(edits, TIMEOUT_SECS);
  const warnings = edited ? [] : warningsAt(settings, ["capture"]);
  const failed = captureFailure(settings.effective);
  const describe = (r: Resolved) =>
    !r.capture.enabled ? "off" : `on, giving up after ${r.capture.timeoutSecs}s`;
  const now = failed ? "failed — using the daemon's own environment" : describe(settings.effective);
  const after = describe(settings.next);
  const tone =
    warnings.length || failed ? "warn" : !edited && now !== after ? "pending" : undefined;
  return (
    <div className={styles.field} data-edited={edited}>
      <div className={styles.fieldHead}>
        Capture <span className={styles.pathHint}>enabled · timeout_secs</span>
        <Info label="capture: what's in effect" tone={tone}>
          <EffectLines
            now={now}
            next={after}
            unsaved={edited}
            warnings={failed ? [failed, ...warnings] : warnings}
          />
        </Info>
      </div>
      <label className={styles.check}>
        <input
          type="checkbox"
          disabled={locked}
          checked={on}
          onChange={(e) =>
            update(
              withEdit(
                doc,
                edits,
                CAPTURE_ENABLED,
                e.target.checked && valueAt(doc, CAPTURE_ENABLED) === undefined
                  ? undefined
                  : e.target.checked,
              ),
            )
          }
        />
        Start sessions from my login shell's environment
      </label>
      <label className={styles.check} style={{ paddingLeft: 22 }}>
        Give up after
        <input
          type="number"
          aria-label="Capture timeout in seconds"
          min={1}
          max={120}
          style={{ width: 64 }}
          disabled={locked || !on}
          value={timeoutText}
          onChange={(e) => {
            setTimeoutText(e.target.value);
            const secs = Number(e.target.value);
            if (e.target.value !== "" && Number.isInteger(secs)) {
              update(withEdit(doc, edits, TIMEOUT_SECS, secs));
            }
          }}
          onBlur={() => setTimeoutText(String(shownTimeout))}
        />
        seconds
      </label>
      <p className={styles.fieldHelp}>
        The daemon runs your shell once at startup and copies its environment (<code>PATH</code>{" "}
        from your profile, nvm, …). Off, or when it fails or times out, sessions start from the
        daemon's own environment. <code>[env]</code> applies on top either way.
      </p>
    </div>
  );
}

function CommandField({ form }: { form: FormProps }) {
  const { doc, edits, settings } = form;
  const onPath = useClaudeOnPath(doc, edits, settings);
  return (
    <TextField
      form={form}
      path={COMMAND}
      title="Claude binary"
      placeholder={onPath ?? "claude, found on the Claude-terminal PATH"}
      describe={(r) =>
        `${r.claudeCommand.path ?? "not found"} (${r.claudeCommand.source === "setting" ? "set here" : "found on PATH"})`
      }
      warning={(value) =>
        value.startsWith("/") || value.startsWith("${")
          ? null
          : // biome-ignore lint/suspicious/noTemplateCurlyInString: TOML's ${VAR}, not JS
            "Must be an absolute path, or claude is looked up on PATH instead. ${VAR} works, e.g. ${HOME}/.local/bin/claude."
      }
    >
      <p className={styles.fieldHelp}>
        Claude terminals run this binary directly, with no shell in between. Leave empty to find{" "}
        <code>claude</code> on the <code>PATH</code> a Claude terminal gets, after{" "}
        <code>[env]</code> and <code>[agent.claude.env]</code>.
      </p>
    </TextField>
  );
}

/** The host's running sessions from the live session list, and how many of those are busy. */
function useSessionCounts(host: string): { running: number; busy: number } {
  const ids = useStore((s) =>
    Object.values(s.sessions)
      .filter((x) => x.status.kind === "running" && hostIdOfPlane(s, x.planeId) === host)
      .map((x) => x.id)
      .join(","),
  );
  const [busy, setBusy] = useState(0);
  useEffect(() => {
    let alive = true;
    void busySessions(ids === "" ? [] : ids.split(",").map(Number)).then(
      (sessions) => alive && setBusy(sessions.filter((x) => x.busy !== null).length),
    );
    return () => {
      alive = false;
    };
  }, [ids]);
  return { running: ids === "" ? 0 : ids.split(",").length, busy };
}

/** Where `claude` resolves with the draft's env tables, unsaved `PATH` edits included. */
function useClaudeOnPath(doc: unknown, edits: Edits, settings: Settings): string | null {
  const env = JSON.stringify(envMap(doc, edits, ENV));
  const agentEnv = JSON.stringify(envMap(doc, edits, AGENT_ENV));
  const saved =
    settings.next.claudeCommand.source === "path" ? settings.next.claudeCommand.path : null;
  const [found, setFound] = useState<string | null>(saved);
  useEffect(() => {
    let alive = true;
    commands.hostClaudeLookup(JSON.parse(env), JSON.parse(agentEnv)).then(
      (path) => alive && setFound(path),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [env, agentEnv]);
  return found;
}

function settingsState(settings: Settings): { text: string; tone?: string } {
  if (loadsNothing(settings.loaded.status)) {
    return { text: "file doesn't load — running with none", tone: "error" };
  }
  if (captureFailure(settings.effective))
    return { text: "login-shell capture failed", tone: "warn" };
  if (settings.pendingRestart) return { text: "saved changes not in effect", tone: "pending" };
  return { text: "in effect" };
}

function uptime(since: number): string {
  const minutes = Math.round((Date.now() - since) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
}

function warningsAt(settings: Settings, path: Path): string[] {
  const key = JSON.stringify(path);
  return settings.next.warnings
    .filter((w) => JSON.stringify(w.path.slice(0, path.length)) === key)
    .map((w) => w.message);
}

function show(value: unknown): string {
  if (value === undefined) return "not set by settings";
  if (value === null) return "unset";
  if (value === "") return '""';
  return typeof value === "string" ? value : tomlText(value);
}
