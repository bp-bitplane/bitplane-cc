import type { SelectedPlane } from "../state/UiState";
import type { CreateFailure, CreateForm } from "./createPlane";

/** The dialog over the window, if any, with what it's about. */
export type DialogState =
  | { readonly kind: "palette" }
  | ({ readonly kind: "launcher" } & SelectedPlane)
  | {
      readonly kind: "create";
      readonly initial: CreateForm;
      /** Why bp created nothing the last time. */
      readonly failure?: CreateFailure;
      /** The plane it copies the members of. */
      readonly duplicateOf?: string;
    }
  | ({ readonly kind: "createLog"; readonly job: string } & SelectedPlane)
  | {
      readonly kind: "closeSession";
      readonly hostId: string;
      readonly session: string;
      /** What runs in it. */
      readonly processName: string;
    }
  | { readonly kind: "daemonInfo"; readonly hostId: string }
  | { readonly kind: "confirmRestart"; readonly hostId: string };
