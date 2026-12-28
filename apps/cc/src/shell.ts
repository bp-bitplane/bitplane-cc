import type { CcSettingsDocument, CcSettingsEdit } from "@bitplane/cc/backend";
import { invoke } from "@tauri-apps/api/core";

// The commands of src-tauri/src/commands.rs, which reject with why they failed.
export const shell = {
  startup: () => invoke<Startup>("startup"),
  ensureGateway: () => invoke<void>("ensure_gateway"),
  readSettings: () => invoke<CcSettingsDocument>("read_settings"),
  editSettings: ({ path, value }: CcSettingsEdit) => invoke<void>("edit_settings", { path, value }),
};

export interface Startup {
  readonly gatewayUrl: string;
  readonly settingsPath: string;
}
