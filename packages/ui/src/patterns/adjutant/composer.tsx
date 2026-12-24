import { ArrowUp, ChevronDown, Clock, Square, X } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { Button, IconButton } from "#components/button";
import { Popover, PopoverContent, PopoverTrigger } from "#components/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from "#components/select";
import { cn } from "#lib/cn";
import { matchSkills, type Skill, SkillMenu, SkillText, skillQuery } from "./skills";
import { USER_BUBBLE } from "./turn";

/**
 * Where the user writes to the agent: ↵ sends, ⇧↵ starts a new line, and esc stops a `busy` turn. What
 * is sent while it is busy is queued, and `offline` keeps the draft but sends nothing. "/"
 * offers the `skills`, and a skill's name is highlighted in the text. The draft is the caller's, so
 * it survives a Choice taking the Composer's place.
 */
export function Composer({
  agentName,
  value,
  onValueChange,
  skills = [],
  busy = false,
  offline,
  controls,
  status,
  onSend,
  onStop,
}: {
  /** What to call the agent, e.g. "Claude". */
  agentName: string;
  value: string;
  onValueChange: (value: string) => void;
  skills?: Skill[];
  busy?: boolean;
  /** Why nothing can be sent now, as the placeholder. */
  offline?: string;
  /** ComposerSettings. */
  controls?: ReactNode;
  /** What goes on now: RunningAgents and a ContextMeter. */
  status?: ReactNode;
  onSend?: () => void;
  onStop?: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(value.length);
  const [current, setCurrent] = useState(0);
  /** Where the slash word starts whose menu esc closed. */
  const [dismissed, setDismissed] = useState<number | null>(null);
  const menuId = useId();
  const canSend = !offline && value.trim() !== "";
  const token = skillQuery(value, caret);
  const matches = token && token.start !== dismissed ? matchSkills(skills, token.query) : [];
  const menuOpen = matches.length > 0;

  // The caret follows a picked skill, and a restored draft opens with it at the end.
  useLayoutEffect(() => {
    field.current?.setSelectionRange(caret, caret);
  }, [caret]);

  const pick = (skill: Skill) => {
    if (!token) return;
    const rest = value.slice(caret).replace(/^[\w:-]*\s?/, "");
    const before = `${value.slice(0, token.start)}/${skill.name} `;
    onValueChange(before + rest);
    setCaret(before.length);
    setCurrent(0);
  };

  const onMenuKey = (key: string): boolean => {
    const skill = matches[current];
    if (key === "ArrowUp") setCurrent((current + matches.length - 1) % matches.length);
    else if (key === "ArrowDown") setCurrent((current + 1) % matches.length);
    else if (key === "Escape") setDismissed(token?.start ?? null);
    else if ((key === "Enter" || key === "Tab") && skill) pick(skill);
    else return false;
    return true;
  };

  return (
    <div className="relative rounded-lg border border-input bg-card focus-within:border-primary/40">
      {menuOpen && <SkillMenu id={menuId} skills={matches} current={current} onPick={pick} />}
      <div className="max-h-50 overflow-y-auto">
        {/* The text is painted by the layer under the textarea, which also gives it its height. */}
        <div className="relative">
          <div aria-hidden className={cn(TEXT, "min-h-12")}>
            <SkillText text={value} skills={skills} />
            {/* Gives a trailing newline its line. */}
            {"\u200b"}
          </div>
          <textarea
            ref={field}
            // biome-ignore lint/a11y/noAutofocus: the input always has the keyboard in an Adjutant tab
            autoFocus
            data-adjutant-input
            aria-label={`Message ${agentName}`}
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-controls={menuOpen ? menuId : undefined}
            aria-activedescendant={menuOpen ? `${menuId}-${current}` : undefined}
            placeholder={
              offline ??
              (busy
                ? `Queue a message for when ${agentName} is done…`
                : `Message ${agentName}…${skills.length > 0 ? " / for skills" : ""}`)
            }
            value={value}
            onChange={(e) => {
              const { value: next, selectionStart } = e.target;
              onValueChange(next);
              setCaret(selectionStart);
              setCurrent(0);
              if (!skillQuery(next, selectionStart)) setDismissed(null);
            }}
            onSelect={(e) => {
              const { selectionStart, selectionEnd } = e.currentTarget;
              if (selectionStart === selectionEnd) setCaret(selectionStart);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (menuOpen && !e.shiftKey && onMenuKey(e.key)) {
                e.preventDefault();
                return;
              }
              if (e.key === "Escape" && busy && !offline) onStop?.();
              if (e.key !== "Enter" || e.shiftKey) return;
              e.preventDefault();
              if (canSend) onSend?.();
            }}
            className={cn(
              TEXT,
              "absolute inset-0 size-full resize-none overflow-hidden bg-transparent text-transparent caret-foreground outline-none selection:bg-primary/30 selection:text-transparent placeholder:text-muted-foreground",
            )}
          />
        </div>
      </div>
      <div className="flex items-center gap-1 px-1.5 pb-1.5">
        {controls}
        <span className="flex-1" />
        {status}
        {busy && (
          <Button
            variant="outline"
            size="icon"
            aria-label="Stop"
            title="Stop (esc)"
            disabled={offline !== undefined}
            onClick={onStop}
          >
            <Square className="fill-current" />
          </Button>
        )}
        {(!busy || canSend) && (
          <Button
            variant="primary"
            size="icon"
            aria-label={busy ? "Queue" : "Send"}
            title={busy ? `Send when ${agentName} is done (↵)` : "Send (↵)"}
            disabled={!canSend}
            onClick={onSend}
          >
            <ArrowUp />
          </Button>
        )}
      </div>
    </div>
  );
}

export interface ComposerSetting {
  label: string;
  value: string;
  options: string[];
  /** The value needs care, such as a mode that never asks. */
  warn?: boolean;
  onChange: (value: string) => void;
}

/**
 * What the next turn runs with, such as the model and the permission mode: one quiet label with the
 * values, which opens to change them.
 */
export function ComposerSettings({ settings }: { settings: ComposerSetting[] }) {
  return (
    <Popover>
      <PopoverTrigger
        title={settings.map(({ label, value }) => `${label}: ${value}`).join("\n")}
        className="flex h-6 min-w-0 cursor-pointer items-center gap-1.5 rounded-sm px-1.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground data-popup-open:text-foreground"
      >
        <span className="truncate">
          {settings.map(({ label, value, warn }, i) => (
            <span key={label}>
              {i > 0 && " · "}
              <span className={cn(warn && "text-warning")}>{value}</span>
            </span>
          ))}
        </span>
        <ChevronDown className="size-3 shrink-0" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        aria-label="Settings for the next turn"
        className="flex w-72 flex-col gap-1.5 p-3"
      >
        {settings.map(({ label, value, options, onChange }) => (
          <div key={label} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
            <Select value={value} onValueChange={(next) => next !== null && onChange(next)}>
              <SelectTrigger aria-label={label}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent aria-label={label}>
                {options.map((option) => (
                  <SelectItem key={option} value={option}>
                    <SelectItemText>{option}</SelectItemText>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** How full the agent's context window is; it turns to a warning near the end. */
export function ContextMeter({ used, size }: { used: number; size: number }) {
  const share = Math.min(1, used / size);
  const percent = Math.round(share * 100);
  const tokens = (n: number) => `${Math.round(n / 1000)}k`;
  const title = `Context: ${tokens(used)} of ${tokens(size)} tokens used`;
  return (
    <span
      role="img"
      aria-label={title}
      title={title}
      className={cn(
        "flex h-6 items-center gap-1.5 px-1.5 text-sm",
        share >= NEARLY_FULL ? "text-warning" : "text-muted-foreground",
      )}
    >
      <svg viewBox="0 0 16 16" className="size-3.5 -rotate-90" aria-hidden>
        <circle cx="8" cy="8" r="6" fill="none" stroke="var(--input)" strokeWidth="2.5" />
        <circle
          cx="8"
          cy="8"
          r="6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          pathLength={100}
          strokeDasharray={`${percent} 100`}
        />
      </svg>
      {percent}%
    </span>
  );
}

export interface QueuedMessage {
  id: string;
  text: string;
}

/**
 * Messages that wait for the running turn to end, as faded UserMessages over the Composer or the
 * Choice. A click takes one back into the draft.
 */
export function QueuedMessages({
  messages,
  skills = [],
  onEdit,
  onCancel,
}: {
  messages: QueuedMessage[];
  skills?: Skill[];
  onEdit?: (id: string) => void;
  onCancel?: (id: string) => void;
}) {
  if (messages.length === 0) return null;
  return (
    <ul
      aria-label="Queued messages"
      className="m-0 mb-3 flex max-h-50 list-none flex-col gap-2 overflow-y-auto p-0"
    >
      {messages.map((message) => (
        <li
          key={message.id}
          className="flex max-w-[80%] shrink-0 items-center gap-1.5 self-end text-muted-foreground"
        >
          <IconButton size="icon-xs" label="Cancel" onClick={() => onCancel?.(message.id)}>
            <X />
          </IconButton>
          <Clock className="size-3 shrink-0" aria-label="Queued" />
          <button
            type="button"
            title="Edit"
            onClick={() => onEdit?.(message.id)}
            className={cn(
              USER_BUBBLE,
              "min-w-0 cursor-pointer text-left outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset",
            )}
          >
            <span className="line-clamp-3">
              <SkillText text={message.text} skills={skills} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The share of the context window from which the meter warns. */
const NEARLY_FULL = 0.8;

/** What the textarea and the layer under it must share for their glyphs to line up. */
const TEXT = "m-0 px-3 pt-2 pb-1 font-sans text-base leading-5 break-words whitespace-pre-wrap";
