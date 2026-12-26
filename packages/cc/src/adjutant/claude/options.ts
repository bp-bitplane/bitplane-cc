import type { Skill } from "@bitplane/ui/patterns";

/** A model the user can pick, by the name Claude takes. */
export interface Model {
  readonly value: string;
  readonly label: string;
  /** Undefined when Claude doesn't say. */
  readonly efforts?: readonly string[];
}

/** Claude's own entry for the model its settings name. */
const DEFAULT = "default";

/** The models Claude reported, without its default: that is picked by picking none. */
export function models(reported: unknown): Model[] {
  return entries(reported).flatMap(({ value, displayName, supportedEffortLevels: efforts }) =>
    typeof value === "string" && value !== DEFAULT
      ? [
          {
            value,
            label: typeof displayName === "string" ? displayName : value,
            ...(Array.isArray(efforts) && { efforts: efforts.map(String) }),
          },
        ]
      : [],
  );
}

/** The commands and skills Claude reported, without `/clear`, which the daemon refuses. */
export function skills(reported: unknown): Skill[] {
  return entries(reported).flatMap(({ name, description }) =>
    typeof name === "string" && name !== "clear"
      ? [{ name, ...(typeof description === "string" && { description }) }]
      : [],
  );
}

/** Claude's mode that never asks. It isn't offered, but the user's own settings can turn it on. */
export const NEVER_ASKS = "bypassPermissions";

const entries = (reported: unknown): Record<string, unknown>[] =>
  Array.isArray(reported)
    ? reported.filter((entry) => typeof entry === "object" && entry !== null)
    : [];
