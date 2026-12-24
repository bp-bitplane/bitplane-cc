import { type KeyboardEvent, useId, useRef, useState } from "react";
import { cn } from "#lib/cn";

export interface ChoiceOption {
  label: string;
  description?: string;
  /** The answer is in the user's own words, typed in the option's row; `label` is its placeholder. */
  input?: boolean;
}

/**
 * What the agent waits for, in the Composer's place: a question, or a confirmation of an edit or a
 * command. ↑ and ↓ move, ↵ or a digit answers, and esc cancels. Give each ask its own `key`, so the
 * next one starts at its first option.
 */
export function Choice({
  title,
  options,
  cancelLabel,
  onAnswer,
  onCancel,
}: {
  title: string;
  options: ChoiceOption[];
  /** What esc does, e.g. "deny" or "skip". */
  cancelLabel: string;
  /** `text` is what the user typed, for an `input` option. */
  onAnswer?: (index: number, text?: string) => void;
  onCancel?: () => void;
}) {
  const [current, setCurrent] = useState(0);
  const rows = useRef<(HTMLElement | null)[]>([]);
  const titleId = useId();

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
    const focus = (index: number) => rows.current[index]?.focus();
    const digit = Number(e.key);
    if (e.key === "ArrowUp") focus((current + options.length - 1) % options.length);
    else if (e.key === "ArrowDown") focus((current + 1) % options.length);
    else if (e.key === "Escape") onCancel?.();
    else if (!options[current]?.input && digit >= 1 && digit <= options.length) {
      if (options[digit - 1]?.input) focus(digit - 1);
      else onAnswer?.(digit - 1);
    } else return;
    e.preventDefault();
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset's legend can't sit inside its border
    <div
      role="group"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      className="overflow-hidden rounded-lg border border-warning-border bg-card"
    >
      <div id={titleId} className="px-3 pt-3 pb-2 text-base font-semibold">
        {title}
      </div>
      <div className="flex flex-col px-1 pb-1">
        {options.map((option, index) => {
          const active = index === current;
          const row = {
            ref: (el: HTMLElement | null) => {
              rows.current[index] = el;
            },
            autoFocus: index === 0,
            tabIndex: active ? 0 : -1,
            "data-adjutant-input": active ? "" : undefined,
            onFocus: () => setCurrent(index),
          };
          const className = cn(
            "flex gap-2 rounded-md px-2 py-1 text-left text-base leading-5 outline-none",
            active ? "bg-primary-soft" : "hover:bg-accent",
          );
          return option.input ? (
            <label key={option.label} className={cn(className, "cursor-text")}>
              <RowNumber active={active}>{index + 1}</RowNumber>
              <input
                {...row}
                aria-label={option.label}
                placeholder={option.label}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  const text = e.currentTarget.value.trim();
                  if (text) onAnswer?.(index, text);
                }}
                className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
              />
            </label>
          ) : (
            <button
              key={option.label}
              type="button"
              {...row}
              onClick={() => onAnswer?.(index)}
              className={cn(className, "cursor-pointer")}
            >
              <RowNumber active={active}>{index + 1}</RowNumber>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn(active && "text-primary-text")}>{option.label}</span>
                {option.description && (
                  <span className={cn("text-sm", !active && "text-muted-foreground")}>
                    {option.description}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <p className="m-0 border-t px-3 py-1.5 text-xs text-muted-foreground">
        ↑ ↓ choose · ↵ answer · esc {cancelLabel}
      </p>
    </div>
  );
}

function RowNumber({ active, children }: { active: boolean; children: number }) {
  return (
    <span
      aria-hidden
      className={cn(
        "w-3 shrink-0 text-right font-mono text-sm leading-5",
        active ? "text-primary-text" : "text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}
