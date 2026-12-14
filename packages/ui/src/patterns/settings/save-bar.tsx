import { Button } from "#components/button";

/** Save and Discard for a page whose edits wait to be saved; goes in SettingsPage's `footer`. */
export function SettingsSaveBar({
  dirty,
  onSave,
  onDiscard,
}: {
  dirty: number;
  onSave?: () => void;
  onDiscard?: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="text-muted-foreground">
        {dirty === 0 ? "No unsaved changes" : `${dirty} unsaved change${dirty === 1 ? "" : "s"}`}
      </span>
      <Button disabled={dirty === 0} onClick={onDiscard}>
        Discard
      </Button>
      <Button variant="primary" disabled={dirty === 0} onClick={onSave}>
        Save
      </Button>
    </div>
  );
}
