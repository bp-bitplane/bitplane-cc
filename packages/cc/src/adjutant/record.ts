/** One stored line of an Adjutant session, or a live text delta in the same form. */
export type AdjutantRecord = { readonly at: number } & (
  | { readonly from: "agent"; readonly m: unknown }
  | { readonly from: "client"; readonly m: ClientMessage }
  | { readonly from: "daemon"; readonly m: DaemonMessage }
);

export interface ClientMessage {
  readonly type: "message";
  readonly id: string;
  readonly text: string;
}

export type DaemonMessage =
  | { readonly type: "spawn"; readonly kind: string; readonly version: string }
  | { readonly type: "answered"; readonly ask: string; readonly answer: Answer }
  /** The daemon restarted during a turn. */
  | { readonly type: "cut" }
  | { readonly type: "closed" };

export type Answer =
  | { readonly type: "allow"; readonly mode?: string }
  | { readonly type: "deny"; readonly message?: string }
  /** By the id of the question. */
  | { readonly type: "answers"; readonly answers: Readonly<Record<string, readonly string[]>> };
