import { useSyncExternalStore } from "react";

// What the frontend needs from where it runs.
export interface FrontendPlatform {
  // Opens a link outside cc.
  readonly openLink: (url: string) => void;
  // A native folder picker; resolves null when cancelled. Without it, paths are typed.
  readonly pickFolder?: () => Promise<string | null>;
  // Whether the window's own controls cover the sidebar's top left corner.
  readonly titlebarInset?: LiveFlag;
}

export interface LiveFlag {
  readonly get: () => boolean;
  readonly subscribe: (onChange: () => void) => () => void;
}

export const useLiveFlag = (flag: LiveFlag = OFF) => useSyncExternalStore(flag.subscribe, flag.get);

const OFF: LiveFlag = { get: () => false, subscribe: () => () => {} };
