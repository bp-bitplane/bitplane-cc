import { Input } from "@bitplane/ui";
import {
  DaemonCard as Card,
  EffectInfo,
  EffectLines,
  EnvTable,
  EnvTableRow,
  SettingsCheckbox,
  SettingsField,
  SettingsNotice,
  SettingsPage,
  SettingsSaveBar,
  SettingsSection,
  type Tone,
} from "@bitplane/ui/patterns";
import { type ReactNode, useEffect, useState } from "react";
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
  const fileProblem = settings ? fileError(settings.file.status, settings.path, "daemon") : null;
  const ops = page ? toOps(page.edits).length : 0;
  return (
    <SettingsPage
      title={label}
      status={<DaemonCard id={id} page={page} />}
      locked={fileProblem !== null}
      notices={
        settings ? (
          <Notices page={page} settings={settings} fileProblem={fileProblem} />
        ) : (
          page?.loadError && (
            <SettingsNotice tone="destructive">
              Couldn't read the settings: {page.loadError}
            </SettingsNotice>
          )
        )
      }
      footer={
        settings && (
          <SettingsSaveBar
            dirty={ops}
            error={page?.saveError ?? undefined}
            saving={page?.saving}
            locked={fileProblem !== null}
            onSave={() => void saveEdits(id)}
            onDiscard={() => discardEdits(id)}
          />
        )
      }
    >
      {page && settings && (
        <HostForm id={id} page={page} settings={settings} locked={fileProblem !== null} />
      )}
    </SettingsPage>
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
  const refused =
    restartError && daemon.kind === "connected" && daemon.instance === restartError.instance
      ? restartError
      : null;
  return (
    <Card
      status={daemon.kind}
      summary={summary}
      update={updateVersion ?? undefined}
      userRun={userRun ? USER_RUN_HINT : undefined}
      restartAttention={pending}
      restartDisabled={daemon.kind !== "connected"}
      restartTitle={pending ? "Restart the daemon to apply saved settings" : "Restart the daemon"}
      facts={[
        { label: "Sessions", value: `${running} running${busy ? `, ${busy} busy` : ""}` },
        ...(state ? [{ label: "Settings", value: state.text, tone: state.tone }] : []),
        ...(settings ? [{ label: "File", value: settings.path, mono: true }] : []),
      ]}
      error={
        daemon.kind === "failed" && daemon.daemonRestart
          ? `Restart failed: ${daemon.message}${daemon.log ? ` Log: ${daemon.log}` : ""}`
          : refused
            ? `Couldn't restart the session daemon: ${refused.message}`
            : undefined
      }
      onDismissError={refused ? dismissRestartError : undefined}
      onInfo={() => void openDaemonInfo(id)}
      onRestart={() => void requestDaemonRestart(id, updateVersion !== null)}
    />
  );
}

function Notices({
  page,
  settings,
  fileProblem,
}: {
  page: Page | undefined;
  settings: Settings;
  fileProblem: string | null;
}) {
  const capture = captureFailure(settings.effective);
  return (
    <>
      {fileProblem && (
        <SettingsNotice tone="destructive">
          <b>{fileProblem}</b>.{" "}
          {loadsNothing(settings.file.status) &&
            settings.file.status.invalid &&
            "The daemon is running with no settings. Fix the file by hand."}{" "}
          Editing is locked.
        </SettingsNotice>
      )}
      {capture && (
        <SettingsNotice tone="warning">
          Sessions are using the daemon's own environment: {capture}. See <Code>[capture]</Code>{" "}
          below.
        </SettingsNotice>
      )}
      {page?.conflict && (
        <SettingsNotice tone="warning">
          The file changed on disk since you opened it. Reloaded; your unsaved edits are kept where
          they don't clash — review and save again.
        </SettingsNotice>
      )}
      {settings.pendingRestart && (
        <SettingsNotice tone="pending">
          Saved, not in effect yet — restart the daemon (↻ above) to apply.
        </SettingsNotice>
      )}
    </>
  );
}

function HostForm({
  id,
  page,
  settings,
  locked,
}: {
  id: string;
  page: Page;
  settings: Settings;
  locked: boolean;
}) {
  const doc = settings.file.document;
  const { edits } = page;
  const update = (next: Edits) => setEdits(id, next);
  const form: FormProps = { doc, edits, settings, locked, update };
  const others = unknownKeys(doc);
  return (
    <>
      <SettingsSection
        title="Environment"
        settingKey="env"
        description={
          <>
            Added to every session's environment and to what the daemon runs itself (<Code>bp</Code>
            , <Code>git</Code>), on top of the login-shell environment. <Code>{VAR_REF}</Code> reads
            the value from below, <Code>VAR = false</Code> removes the variable, <Code>$$</Code> is
            a literal <Code>$</Code>. Regular terminals get it before your shell profile runs.
          </>
        }
      >
        <Env form={form} table={ENV} effective={settings.effective.env} next={settings.next.env} />
      </SettingsSection>
      <SettingsSection
        title="Terminal"
        settingKey="terminal"
        description={
          <>
            Regular terminals start as login shells (<Code>-l</Code>); the login-shell capture uses
            the same shell. Claude terminals don't use a shell.
          </>
        }
      >
        <TextField
          form={form}
          path={SHELL}
          title="Shell"
          placeholder="Default: $SHELL, else your account's shell, else /bin/sh"
          description="An absolute path; leave empty for the default."
          describe={(r) =>
            `${r.shell.path} (${r.shell.source === "setting" ? "set here" : "default"})`
          }
        />
      </SettingsSection>
      <SettingsSection
        title="Login-shell environment"
        settingKey="capture"
        description={
          <>
            The daemon runs your shell once at startup and copies its environment (<Code>PATH</Code>{" "}
            from your profile, nvm, …). Off, or when it fails or times out, sessions start from the
            daemon's own environment. <Code>[env]</Code> applies on top either way.
          </>
        }
      >
        <CaptureField form={form} />
      </SettingsSection>
      <SettingsSection title="Claude terminals" settingKey="agent.claude">
        <CommandField form={form} />
        <SettingsSection
          nested
          title="Environment for Claude terminals, on top of [env]"
          settingKey="env"
        >
          <Env
            form={form}
            table={AGENT_ENV}
            effective={settings.effective.agentClaudeEnv}
            next={settings.next.agentClaudeEnv}
          />
        </SettingsSection>
      </SettingsSection>
      {others.length > 0 && (
        <SettingsSection
          title="Other keys"
          description="Set in the file, not editable here: this cc doesn't know them."
        >
          <div className="flex flex-col font-mono text-sm text-muted-foreground">
            {others.map(({ key, value }) => (
              <div key={key}>
                {key} = {value}
              </div>
            ))}
          </div>
        </SettingsSection>
      )}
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

function Env({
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
  return (
    <EnvTable
      label={`[${table.join(".")}]`}
      onAdd={
        locked
          ? undefined
          : (added) =>
              draftValue(doc, edits, [...table, added]) === undefined &&
              update(withEdit(doc, edits, [...table, added], ""))
      }
    >
      {envRows(doc, edits, table).map((row) => {
        const path = [...table, row.name];
        const warnings = row.edited ? [] : warningsAt(settings, path);
        const now = effective[row.name];
        const after = next[row.name];
        const pending = !row.edited && JSON.stringify(now) !== JSON.stringify(after);
        return (
          <EnvTableRow
            key={row.name}
            name={row.name}
            value={
              row.value === false
                ? null
                : typeof row.value === "string"
                  ? row.value
                  : tomlText(row.value)
            }
            tone={warnings.length ? "warning" : pending ? "pending" : undefined}
            effect={
              <EffectLines
                now={show(now)}
                next={show(after)}
                unsaved={row.edited}
                warnings={warnings}
              />
            }
            edited={row.edited}
            locked={locked}
            onRename={(to) => update(renameEnv(doc, edits, table, row.name, to))}
            onChange={(value) => update(withEdit(doc, edits, path, value))}
            onToggleUnset={() =>
              update(withEdit(doc, edits, path, row.value === false ? "" : false))
            }
            onRemove={() => update(withEdit(doc, edits, path, undefined))}
          />
        );
      })}
    </EnvTable>
  );
}

function TextField({
  form,
  path,
  title,
  placeholder,
  description,
  describe,
  warning,
}: {
  form: FormProps;
  path: Path;
  title: string;
  placeholder: string;
  description: ReactNode;
  describe: (resolved: Resolved) => string;
  warning?: (value: string) => string | null;
}) {
  const { doc, edits, settings, update } = form;
  const value = draftValue(doc, edits, path);
  const text = typeof value === "string" ? value : "";
  const edited = isEdited(edits, path);
  const warnings = edited ? [] : warningsAt(settings, path);
  const now = describe(settings.effective);
  const after = describe(settings.next);
  const key = path[path.length - 1];
  const fieldWarning = text && warning ? warning(text) : null;
  return (
    <SettingsField
      label={title}
      settingKey={key}
      description={description}
      edited={edited}
      warnings={fieldWarning ? [fieldWarning] : []}
      info={
        <EffectInfo
          label={`${key}: what's in effect`}
          tone={warnings.length ? "warning" : !edited && now !== after ? "pending" : undefined}
        >
          <EffectLines now={now} next={after} unsaved={edited} warnings={warnings} />
        </EffectInfo>
      }
    >
      <Input
        className="font-mono"
        placeholder={placeholder}
        spellCheck={false}
        value={text}
        onChange={(e) =>
          update(withEdit(doc, edits, path, e.target.value === "" ? undefined : e.target.value))
        }
      />
    </SettingsField>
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
  return (
    <SettingsCheckbox
      label="Start sessions from my login shell's environment"
      settingKey={["enabled", "timeout_secs"]}
      edited={edited}
      checked={on}
      onCheckedChange={(checked) =>
        update(
          withEdit(
            doc,
            edits,
            CAPTURE_ENABLED,
            checked && valueAt(doc, CAPTURE_ENABLED) === undefined ? undefined : checked,
          ),
        )
      }
      info={
        <EffectInfo
          label="capture: what's in effect"
          tone={
            warnings.length || failed ? "warning" : !edited && now !== after ? "pending" : undefined
          }
        >
          <EffectLines
            now={now}
            next={after}
            unsaved={edited}
            warnings={failed ? [failed, ...warnings] : warnings}
          />
        </EffectInfo>
      }
    >
      <div className="flex items-center gap-1.5">
        Give up after
        <Input
          type="number"
          aria-label="Capture timeout in seconds"
          min={1}
          max={120}
          className="w-16"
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
      </div>
    </SettingsCheckbox>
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
      description={
        <>
          Claude terminals run this binary directly, with no shell in between. Leave empty to find{" "}
          <Code>claude</Code> on the <Code>PATH</Code> a Claude terminal gets, after{" "}
          <Code>[env]</Code> and <Code>[agent.claude.env]</Code>.
        </>
      }
      describe={(r) =>
        `${r.claudeCommand.path ?? "not found"} (${r.claudeCommand.source === "setting" ? "set here" : "found on PATH"})`
      }
      warning={(value) =>
        value.startsWith("/") || value.startsWith("${")
          ? null
          : // biome-ignore lint/suspicious/noTemplateCurlyInString: TOML's ${VAR}, not JS
            "Must be an absolute path, or claude is looked up on PATH instead. ${VAR} works, e.g. ${HOME}/.local/bin/claude."
      }
    />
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

function settingsState(settings: Settings): { text: string; tone?: Tone } {
  if (loadsNothing(settings.loaded.status)) {
    return { text: "file doesn't load — running with none", tone: "destructive" };
  }
  if (captureFailure(settings.effective))
    return { text: "login-shell capture failed", tone: "warning" };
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

// biome-ignore lint/suspicious/noTemplateCurlyInString: TOML's ${VAR}, not JS
const VAR_REF = "${VAR}";

function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono">{children}</code>;
}
