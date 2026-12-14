import { useEffect, useState } from "react";
import { ACCENT_SWATCHES, DEFAULT_ACCENT, isAccent } from "../../accent";

/**
 * The accent swatches (default first) and a hex field, as on the Settings cc page. The field
 * commits a valid hex, lowercased, on Enter or blur, and puts back the current one otherwise.
 */
export function AccentPicker({
  value,
  defaultAccent = DEFAULT_ACCENT,
  disabled = false,
  onChange,
}: {
  value: string;
  defaultAccent?: string;
  disabled?: boolean;
  onChange?: (hex: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    const hex = text.toLowerCase();
    if (isAccent(hex) && hex !== value.toLowerCase()) onChange?.(hex);
    else setText(value);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {[defaultAccent, ...ACCENT_SWATCHES].map((swatch) => (
        <button
          type="button"
          key={swatch}
          aria-label={`Accent ${swatch}`}
          aria-pressed={swatch === value.toLowerCase()}
          disabled={disabled}
          onClick={() => onChange?.(swatch)}
          style={{ background: swatch }}
          className="size-5.5 cursor-pointer rounded-full outline-offset-2 disabled:cursor-default disabled:opacity-30 aria-pressed:outline-2 aria-pressed:outline-foreground"
        />
      ))}
      <input
        aria-label="Accent hex"
        disabled={disabled}
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.target.value.trim())}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className="h-7 w-22.5 rounded-sm border border-input bg-background px-2 font-mono text-sm outline-none select-text focus:border-primary disabled:opacity-30"
      />
    </div>
  );
}
