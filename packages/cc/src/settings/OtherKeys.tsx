import { SettingsSection } from "@bitplane/ui/patterns";

// Keys the file sets that this cc has no form for.
export function OtherKeys({ keys }: { keys: readonly { key: string; value: string }[] }) {
  return (
    <SettingsSection
      title="Other keys"
      description="Set in the file, not editable here: this cc doesn't know them."
    >
      <div className="flex flex-col font-mono text-sm text-muted-foreground">
        {keys.map(({ key, value }) => (
          <div key={key}>
            {key} = {value}
          </div>
        ))}
      </div>
    </SettingsSection>
  );
}
