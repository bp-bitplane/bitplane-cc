import { screens as dialogs } from "./dialogs";
import { screens as fileTabs } from "./file-tabs";
import { screens as hosts } from "./hosts";
import { screens as mainArea } from "./main-area";
import type { Screen } from "./screen";
import { screens as sessions } from "./sessions";
import { screens as settings } from "./settings";
import { screens as toolPanel } from "./tool-panel";

export const SCREENS: Screen[] = [
  ...mainArea,
  ...hosts,
  ...sessions,
  ...fileTabs,
  ...toolPanel,
  ...dialogs,
  ...settings,
];
