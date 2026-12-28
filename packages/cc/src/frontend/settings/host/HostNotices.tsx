import type { Settings } from "@bitplane/protocol/schema";
import { SettingsNotice } from "@bitplane/ui/patterns";
import { loadsNothing } from "../../../backend/settings/fileStatus";
import type { HostSettingsPage } from "../../../backend/state/hostSettings";
import { Code } from "../Code";
import { captureFailure } from "../settingsView";

// `restartOn` is the host of a daemon run there, which cc can't restart.
export function HostNotices({
  page,
  settings,
  fileProblem,
  restartOn,
}: {
  page: HostSettingsPage | undefined;
  settings: Settings;
  fileProblem: string | null;
  restartOn: string | undefined;
}) {
  const capture = captureFailure(settings.effective);
  const { status } = settings.file;
  return (
    <>
      {fileProblem && (
        <SettingsNotice tone="destructive">
          <b>{fileProblem}</b>.{" "}
          {loadsNothing(status) &&
            "invalid" in status &&
            "The daemon is running with no settings. Fix the file by hand."}{" "}
          Editing is locked.
        </SettingsNotice>
      )}
      {settings.next.warnings.length > 0 && (
        <SettingsNotice tone="warning">
          {settings.next.warnings.map((warning) => (
            <div key={`${warning.path.join(".")}: ${warning.message}`}>
              <Code>{warning.path.join(".")}</Code>: {warning.message}
            </div>
          ))}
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
          The file changed since you opened it. Reloaded; your unsaved edits are kept where they
          don't clash — review and save again.
        </SettingsNotice>
      )}
      {settings.pendingRestart &&
        (restartOn ? (
          <SettingsNotice tone="warning">
            Saved, not in effect: cc can't restart a daemon run on the host. Restart it on{" "}
            {restartOn} to apply.
          </SettingsNotice>
        ) : (
          <SettingsNotice tone="pending">
            Saved, not in effect yet — restart the daemon (↻ above) to apply.
          </SettingsNotice>
        ))}
    </>
  );
}
