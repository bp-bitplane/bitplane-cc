import { useEffect, useRef } from "react";
import { cn } from "#lib/cn";

export interface Skill {
  /** Without the slash, e.g. "code-review". */
  name: string;
  description?: string;
}

/** The user's text with every `/skill` the agent knows highlighted; an unknown one stays plain. */
export function SkillText({ text, skills }: { text: string; skills: Skill[] }) {
  return text.split(SKILL).map((part, i) =>
    part.startsWith("/") && skills.some((skill) => skill.name === part.slice(1)) ? (
      <span
        // biome-ignore lint/suspicious/noArrayIndexKey: a part is its place in the text
        key={i}
        data-skill
        // Only paint: the Composer lays this under its textarea, so the glyphs mustn't move.
        className="rounded-sm bg-primary/15 text-primary-text ring-1 ring-primary/60"
      >
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** The `/word` the caret is in or right after, up to the caret. */
export function skillQuery(text: string, caret: number): { start: number; query: string } | null {
  const match = /(?:^|\s)\/([\w:-]*)$/.exec(text.slice(0, caret));
  if (!match) return null;
  const query = match[1] ?? "";
  return { start: caret - query.length - 1, query };
}

/** Skills whose name contains `query`, those starting with it first; none once it's typed in full. */
export function matchSkills(skills: Skill[], query: string): Skill[] {
  const q = query.toLowerCase();
  const matches = skills.filter((skill) => skill.name.toLowerCase().includes(q));
  if (matches.length === 1 && matches[0]?.name === query) return [];
  const rank = (skill: Skill) => (skill.name.toLowerCase().startsWith(q) ? 0 : 1);
  return matches.sort((a, b) => rank(a) - rank(b));
}

/** The skills to pick from, over the Composer; the keys and the focus stay in its textarea. */
export function SkillMenu({
  id,
  skills,
  current,
  onPick,
}: {
  id: string;
  skills: Skill[];
  current: number;
  onPick: (skill: Skill) => void;
}) {
  const active = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls whenever another row is current
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <div className="absolute inset-x-0 bottom-full z-10 mb-1 overflow-hidden rounded-lg border border-input bg-popover shadow-md">
      <div id={id} role="listbox" aria-label="Skills" className="max-h-60 overflow-y-auto p-1">
        {skills.map((skill, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the Composer's textarea takes the keys
          <div
            key={skill.name}
            ref={index === current ? active : undefined}
            id={`${id}-${index}`}
            role="option"
            tabIndex={-1}
            aria-selected={index === current}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(skill)}
            className={cn(
              "flex cursor-pointer items-baseline gap-3 rounded-md px-2 py-1 leading-5",
              index === current ? "bg-primary-soft" : "hover:bg-accent",
            )}
          >
            <span className="shrink-0 text-base text-primary-text">/{skill.name}</span>
            <span
              className={cn(
                "min-w-0 truncate text-sm",
                index !== current && "text-muted-foreground",
              )}
            >
              {skill.description}
            </span>
          </div>
        ))}
      </div>
      <p className="m-0 border-t px-3 py-1.5 text-xs text-muted-foreground">
        ↑ ↓ choose · ↵ insert · esc close
      </p>
    </div>
  );
}

const SKILL = /(?<=^|\s)(\/[\w:-]+)(?=\s|$)/;
