import { Input } from "@bitplane/ui";
import { SettingsField } from "@bitplane/ui/patterns";
import { useEffect, useState } from "react";
import type { GatewayPageActions } from "./GatewayPage";

export function GatewayNameField({
  name,
  onRename,
}: {
  name: string;
  onRename: GatewayPageActions["onRename"];
}) {
  const [text, setText] = useState(name);
  const [error, setError] = useState<string>();
  useEffect(() => setText(name), [name]);
  const rename = async () => {
    if (text.trim() === name) return;
    const failed = await onRename(text.trim() || null);
    setError(failed);
    if (failed) setText(name);
  };
  return (
    <SettingsField
      label="Name"
      width="sm"
      error={error}
      description="Shown in the host filter and in host titles. Saved at once."
    >
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void rename()}
        onKeyDown={(e) => e.key === "Enter" && void rename()}
      />
    </SettingsField>
  );
}
