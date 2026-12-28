import { useAtomValue } from "@effect/atom-react";
import { Cause, type Context, Effect, Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useMemo } from "react";
import type { FileTarget } from "../../backend/files/fileContents";
import type { DaemonState } from "../../backend/state/DaemonState";
import { onHost, runtime } from "../app/atoms";
import type { FileReader } from "./FileTabView";

// A file tab's reads on `hostId`, against `target`; undefined until both are known. Each
// read runs on its own, so reads in flight together each get their own answer.
export function useFileReader(
  hostId: string | undefined,
  target: FileTarget | undefined,
): FileReader | undefined {
  const app = useAtomValue(runtime);
  const context = AsyncResult.isSuccess(app) ? app.value : undefined;
  return useMemo(() => {
    if (hostId === undefined || target === undefined || context === undefined) return undefined;
    const read = <A, E>(call: (daemon: DaemonState) => Effect.Effect<A, E>) =>
      value(context, onHost(hostId, call));
    const root = target.root;
    return {
      diff: (file, force) => read((daemon) => daemon.fileDiff(target, file, force)),
      text: (path) => read((daemon) => daemon.fileText(root, path)),
      contents: (file) => read((daemon) => daemon.fileContents(target, file)),
      isFolder: (path) => read((daemon) => daemon.fileIsFolder(root, path)),
    };
  }, [hostId, target, context]);
}

// The effect's value, or an Error saying why there's none.
async function value<A, E, R>(
  context: Context.Context<R>,
  effect: Effect.Effect<A, E, R>,
): Promise<A> {
  const exit = await Effect.runPromiseExit(Effect.provide(effect, context));
  if (Exit.isSuccess(exit)) return exit.value;
  const error = Cause.squash(exit.cause);
  throw error instanceof Error ? error : new Error(String(error));
}
