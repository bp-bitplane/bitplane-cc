import { DaemonCard, SettingsNotice, SettingsPage, SettingsSaveBar } from "@bitplane/ui/patterns";
import { type Edits, toOps } from "../../../backend/settings/draft";
import { fileError } from "../../../backend/settings/fileStatus";
import { type HostSettingsPage, isLocked } from "../../../backend/state/hostSettings";
import type { DaemonCardView } from "../settingsView";
import { HostForm } from "./HostForm";
import { HostNotices } from "./HostNotices";

export interface HostPageActions {
  onEdit: (edits: Edits) => void;
  onSave: () => void;
  onDiscard: () => void;
  // `update` starts the gateway's newer daemon version instead.
  onRestart: (update: boolean) => void;
  onInfo: () => void;
}

// A host's settings, read from its daemon each time the page opens and saved in one go.
export function HostPage({
  hostId,
  label,
  card,
  page,
  actions,
}: {
  hostId: string;
  label: string;
  card: DaemonCardView;
  page: HostSettingsPage | undefined;
  actions: HostPageActions;
}) {
  const settings = page?.settings;
  const locked = page !== undefined && isLocked(page);
  const fileProblem = settings
    ? fileError(settings.file.status, settings.path, "daemon", "TOML")
    : null;
  const pending = settings?.pendingRestart ?? false;
  return (
    <SettingsPage
      title={label}
      status={
        <DaemonCard
          status={card.status}
          summary={card.summary}
          update={card.update}
          userRun={card.userRun}
          restartAttention={card.restartAttention}
          restartDisabled={card.restartDisabled}
          restartTitle={
            pending ? "Restart the daemon to apply saved settings" : "Restart the daemon"
          }
          facts={[...card.facts]}
          error={card.error}
          onInfo={actions.onInfo}
          onRestart={() => actions.onRestart(card.update !== undefined)}
        />
      }
      locked={locked}
      notices={
        settings ? (
          <HostNotices
            page={page}
            settings={settings}
            fileProblem={fileProblem}
            restartOn={card.userRun ? hostId : undefined}
          />
        ) : (
          page?.loadError && (
            <SettingsNotice tone="destructive">
              Couldn't read the settings: {page.loadError}
            </SettingsNotice>
          )
        )
      }
      footer={
        settings &&
        page && (
          <SettingsSaveBar
            dirty={toOps(page.edits).length}
            error={saveError(page)}
            saving={page.saving}
            locked={locked}
            onSave={actions.onSave}
            onDiscard={actions.onDiscard}
          />
        )
      }
    >
      {page && settings && (
        <HostForm page={page} settings={settings} locked={locked} onEdit={actions.onEdit} />
      )}
    </SettingsPage>
  );
}

function saveError(page: HostSettingsPage): string | undefined {
  if (page.invalid) return `Couldn't save ${page.invalid.path.join(".")}: ${page.invalid.message}`;
  return page.saveError && `Couldn't save: ${page.saveError}`;
}
