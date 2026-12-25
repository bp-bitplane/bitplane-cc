import type { SelectedPlane } from "../state/UiState";

/** The dialog over the window, if any, with what it's about. */
export type DialogState =
  | { readonly kind: "palette" }
  | ({ readonly kind: "launcher" } & SelectedPlane)
  | ({ readonly kind: "createLog"; readonly job: string } & SelectedPlane)
  | {
      readonly kind: "closeSession";
      readonly hostId: string;
      readonly session: string;
      /** What runs in it. */
      readonly processName: string;
    }
  | { readonly kind: "daemonInfo"; readonly hostId: string };
