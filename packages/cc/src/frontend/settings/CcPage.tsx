import { AccentPicker, SettingsField, SettingsNotice, SettingsPage } from "@bitplane/ui/patterns";
import { useState } from "react";
import { unknownKeys } from "../../backend/settings/draft";
import { fileError, loadsNothing } from "../../backend/settings/fileStatus";
import type { CcSettingsStateData } from "../../backend/state/CcSettingsState";
import { Code } from "./Code";
import { OtherKeys } from "./OtherKeys";

// The keys of cc's settings that cc's own forms set.
const KNOWN = ["accent", "gateways"];

// cc's own settings; `onAccent` applies and saves an accent, resolving to why it couldn't.
export function CcPage({
  cc,
  onAccent,
}: {
  cc: CcSettingsStateData;
  onAccent: (accent: string) => Promise<string | undefined>;
}) {
  const [error, setError] = useState<string>();
  const { status } = cc.file;
  const problem = fileError(status, cc.path, "cc", cc.format);
  const accentWarnings = cc.warnings.filter((warning) => warning.path[0] === "accent");
  const otherWarnings = cc.warnings.filter((warning) => warning.path[0] !== "accent");
  const others = unknownKeys(cc.file.document).filter(
    ({ key }) => !KNOWN.some((known) => key === known || key.startsWith(`${known}.`)),
  );
  return (
    <SettingsPage
      title="cc"
      path={cc.path}
      locked={problem !== null}
      notices={
        <>
          {problem && (
            <SettingsNotice tone="destructive">
              <b>{problem}</b>. cc is using its defaults
              {loadsNothing(status) && "invalid" in status && "; fix it by hand"}. Editing is
              locked.
            </SettingsNotice>
          )}
          {otherWarnings.length > 0 && (
            <SettingsNotice tone="warning">
              {otherWarnings.map((warning) => (
                <div key={`${warning.path.join(".")}: ${warning.message}`}>
                  <Code>{warning.path.join(".")}</Code>: {warning.message}
                </div>
              ))}
            </SettingsNotice>
          )}
        </>
      }
    >
      <SettingsField
        label="Accent colour"
        settingKey="accent"
        width="full"
        warnings={accentWarnings.map((warning) => warning.message)}
        error={error}
        description="Applied and saved at once."
      >
        <AccentPicker
          value={cc.accent}
          defaultAccent={cc.defaultAccent}
          disabled={problem !== null}
          onChange={(hex) => void onAccent(hex).then(setError)}
        />
      </SettingsField>
      {others.length > 0 && <OtherKeys keys={others} />}
    </SettingsPage>
  );
}
