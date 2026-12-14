import { Button } from "#components/button";

/**
 * Save and Discard for a page whose edits wait to be saved; goes in SettingsPage's `footer`. A
 * `locked` page can still discard its edits, never save them.
 */
export function SettingsSaveBar({
  dirty,
  error,
  saving = false,
  locked = false,
  onSave,
  onDiscard,
}: {
  dirty: number;
  /** Why the last save failed. */
  error?: string;
  saving?: boolean;
  locked?: boolean;
  onSave?: () => void;
  onDiscard?: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      {error && <span className="mr-auto text-destructive">{error}</span>}
      <span className="text-muted-foreground">
        {dirty === 0 ? "No unsaved changes" : `${dirty} unsaved change${dirty === 1 ? "" : "s"}`}
      </span>
      <Button disabled={dirty === 0} onClick={onDiscard}>
        Discard
      </Button>
      <Button variant="primary" disabled={dirty === 0 || saving || locked} onClick={onSave}>
        Save
      </Button>
    </div>
  );
}
