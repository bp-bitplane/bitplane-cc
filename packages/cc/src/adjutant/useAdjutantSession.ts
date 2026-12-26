import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Cause, Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useCallback, useContext, useEffect } from "react";
import {
  answerAdjutantAtom,
  composingAtom,
  conversationsAtom,
  sendAdjutantAtom,
  showConversationAtom,
  stopAdjutantAtom,
} from "../app/atoms";
import { AdjutantError, type AdjutantSession } from "../clients/adjutant";
import { RpcError } from "../clients/RpcClient";
import {
  type Composing,
  enqueue,
  lost,
  nextStep,
  type Problem,
  type Queued,
  refused,
  sent,
  settingsOf,
  startSending,
  submit,
  takeBack,
  takeBackQueue,
} from "./composing";
import { isRunning } from "./conversation";
import type { Answer } from "./record";

/** A session's conversation and what the user is about to say in it. */
export function useAdjutantSession(hostId: string, session: AdjutantSession) {
  const tab = tabKey(hostId, session.id);
  const conversations = useAtomValue(conversationsAtom(hostId));
  const loaded = AsyncResult.isSuccess(conversations)
    ? conversations.value?.get(session.id)
    : undefined;
  const composing = useAtomValue(composingAtom(tab));
  const setComposing = useAtomSet(composingAtom(tab));
  const stop = useAtomSet(stopAdjutantAtom(tab), { mode: "promiseExit" });
  const answer = useAtomSet(answerAdjutantAtom(tab), { mode: "promiseExit" });
  const target = { hostId, session: session.id };
  const busy = session.state !== "idle" || (loaded ? isRunning(loaded.conversation) : false);
  const say = useCallback(
    (text: string) => setComposing((c) => enqueue(c, { id: crypto.randomUUID(), text }, busy)),
    [setComposing, busy],
  );
  const report = (exit: Exit.Exit<unknown, unknown>) => {
    const problem = Exit.isFailure(exit) ? problemOf(exit.cause) : undefined;
    // Another client was faster, or the agent went on: nothing to tell.
    if (problem && problem.code !== "ASK_GONE") setComposing((c) => ({ ...c, problem }));
  };
  return {
    loaded,
    busy,
    composing,
    setComposing,
    submit: () => setComposing((c) => submit(c, crypto.randomUUID(), busy)),
    say,
    stop: () => {
      setComposing(takeBackQueue);
      stop(target).then(report);
    },
    answer: (ask: string, given: Answer) => answer({ ...target, ask, answer: given }).then(report),
  };
}

/**
 * Loads the conversation and sends what waits in the queue. Rendered for every session whose tab was
 * shown, so that a queue goes on while another tab is on screen.
 */
export function AdjutantSender({ hostId, session }: { hostId: string; session: AdjutantSession }) {
  const tab = tabKey(hostId, session.id);
  const registry = useContext(RegistryContext);
  const show = useAtomSet(showConversationAtom(tab));
  const send = useAtomSet(sendAdjutantAtom(tab), { mode: "promiseExit" });
  const { loaded, composing } = useAdjutantSession(hostId, session);
  const { id, kind } = session;

  useEffect(() => show({ hostId, session: id, kind }), [show, hostId, id, kind]);

  useEffect(() => {
    const atom = composingAtom(tab);
    const change = (next: (c: Composing) => Composing) => registry.update(atom, next);
    // Read again: this effect may run twice for one state, and must not send twice.
    const current = registry.get(atom);
    if (current !== composing || !loaded) return;
    const step = nextStep(current, session, loaded);
    if (step.type === "sent") change(sent);
    if (step.type === "return") change((c) => takeBack(c));
    if (step.type !== "send") return;
    const { message } = step;
    const settings = settingsOf(current.picked, session.settings);
    change((c) => startSending(c, message));
    send({ hostId, session: id, message: { id: message.id, text: message.text }, settings }).then(
      (exit) => {
        if (Exit.isFailure(exit))
          change((c) => afterFailure(c, message, exit.cause, session, loaded.connection));
      },
    );
  }, [registry, send, tab, hostId, id, session, loaded, composing]);

  return null;
}

function afterFailure(
  c: Composing,
  message: Queued,
  cause: Cause.Cause<unknown>,
  session: AdjutantSession,
  connection: number,
): Composing {
  const problem = problemOf(cause);
  if (!problem) return lost(c, message.id, connection);
  return problem.code === "TURN_RUNNING" ? refused(c, message.id, session) : takeBack(c, problem);
}

/** What the daemon said no with; undefined when it didn't answer. */
function problemOf(cause: Cause.Cause<unknown>): Problem | undefined {
  const error = Option.getOrUndefined(Cause.findErrorOption(cause));
  if (error instanceof AdjutantError) return { code: error.code, message: error.message };
  if (error instanceof RpcError) return { code: "FAILED", message: error.message };
  return undefined;
}

/** Names a session among all hosts. */
export const tabKey = (hostId: string, session: string) => `${hostId}\0${session}`;
