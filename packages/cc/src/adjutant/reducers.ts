import { reduce as claude } from "./claude/reduce";
import type { Conversation } from "./conversation";
import type { AdjutantRecord } from "./record";

type Reduce = (c: Conversation, record: AdjutantRecord) => Conversation;

const REDUCERS: Partial<Record<string, Reduce>> = { claude };

/** How to read the conversations of an agent kind; undefined for a kind cc can't show. */
export const reducerOf = (kind: string): Reduce | undefined => REDUCERS[kind];
