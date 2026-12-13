/** The accent colour's CSS variables, derived at runtime from one `#rrggbb`. */

/** Offered after the default accent. */
export const ACCENT_SWATCHES = ["#7c8cff", "#ff8a4c", "#e05cc0", "#8fd14f", "#f2c94c"];

const VARS = ["--accent", "--accent-hover", "--accent-soft", "--accent-ink", "--accent-text"];

export function isAccent(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

export function accentVars(hex: string): Record<string, string> {
  const rgb = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const mix = (toward: number, amount: number) =>
    `#${rgb
      .map((c) =>
        Math.round(c + (toward - c) * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  return {
    "--accent": hex.toLowerCase(),
    "--accent-hover": mix(255, 0.15),
    "--accent-soft": `rgba(${rgb.join(", ")}, 0.14)`,
    "--accent-ink": mix(0, 0.88),
    "--accent-text": mix(255, 0.65),
  };
}

/** The default keeps theme.css's hand-tuned values. */
export function applyAccent(
  hex: string,
  defaultAccent: string,
  root: HTMLElement = document.documentElement,
): void {
  if (hex.toLowerCase() === defaultAccent.toLowerCase() || !isAccent(hex)) {
    for (const name of VARS) root.style.removeProperty(name);
    return;
  }
  for (const [name, value] of Object.entries(accentVars(hex))) root.style.setProperty(name, value);
}
