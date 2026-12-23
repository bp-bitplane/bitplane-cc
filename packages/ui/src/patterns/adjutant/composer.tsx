import { ArrowUp, Square } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "#components/button";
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

/**
 * Where the user writes to Claude: ↵ sends, ⇧↵ starts a new line, and esc stops a `busy` turn. "/"
 * offers the `skills`, and a skill's name is highlighted in the text. The draft is the caller's, so
 * it survives a Choice taking the Composer's place.
 */
export function Composer({
  value,
  onValueChange,
  skills = [],
  busy = false,
  controls,
  onSend,
  onStop,
}: {
  value: string;
  onValueChange: (value: string) => void;
  skills?: Skill[];
  busy?: boolean;
  /** ComposerSelects for what the next turn runs with. */
  controls?: ReactNode;
  onSend?: () => void;
  onStop?: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(value.length);
  const [current, setCurrent] = useState(0);
  /** Where the slash word starts whose menu esc closed. */
  const [dismissed, setDismissed] = useState<number | null>(null);
  const menuId = useId();
  const canSend = !busy && value.trim() !== "";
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
            aria-label="Message Claude"
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-controls={menuOpen ? menuId : undefined}
            aria-activedescendant={menuOpen ? `${menuId}-${current}` : undefined}
            placeholder={
              busy
                ? "Claude is working…"
                : `Message Claude…${skills.length > 0 ? " / for skills" : ""}`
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
              if (e.key === "Escape" && busy) onStop?.();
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
        {busy ? (
          <Button
            variant="outline"
            size="icon"
            aria-label="Stop"
            title="Stop (esc)"
            onClick={onStop}
            className="ml-auto"
          >
            <Square className="fill-current" />
          </Button>
        ) : (
          <Button
            variant="primary"
            size="icon"
            aria-label="Send"
            title="Send (↵)"
            disabled={!canSend}
            onClick={onSend}
            className="ml-auto"
          >
            <ArrowUp />
          </Button>
        )}
      </div>
    </div>
  );
}

/** A quiet select in the Composer, such as the model or the permission mode. */
export function ComposerSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => next !== null && onChange(next)}>
      <SelectTrigger
        aria-label={label}
        title={label}
        className="h-6 w-auto border-transparent bg-transparent px-1.5 text-sm text-muted-foreground"
      >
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
  );
}

/** What the textarea and the layer under it must share for their glyphs to line up. */
const TEXT = "m-0 px-3 pt-2 pb-1 font-sans text-base leading-5 break-words whitespace-pre-wrap";
