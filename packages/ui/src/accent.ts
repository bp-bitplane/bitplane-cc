import { contrastRatio, parseHex, type Rgb, toHex } from "./contrast";

export type Theme = "dark" | "light";

export const DEFAULT_ACCENT = "#4cb8b4";

/** Offered after the default accent. */
export const ACCENT_SWATCHES = ["#7c8cff", "#ff8a4c", "#e05cc0", "#8fd14f", "#f2c94c"];

export const LIGHT_BACKGROUND = "#ffffff";

export function isAccent(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

export function accentVars(hex: string): Record<string, string> {
  const rgb = parseHex(hex.toLowerCase());
  const lightFill = darkenUntil(rgb, 3);
  return {
    "--custom-primary-dark": toHex(rgb),
    "--custom-primary-hover-dark": toHex(mix(rgb, 255, 0.15)),
    "--custom-primary-soft-dark": `rgba(${rgb.join(", ")}, 0.14)`,
    "--custom-primary-foreground-dark": toHex(mix(rgb, 0, 0.88)),
    "--custom-primary-text-dark": toHex(mix(rgb, 255, 0.65)),
    "--custom-primary-light": toHex(lightFill),
    "--custom-primary-hover-light": toHex(mix(lightFill, 0, 0.12)),
    "--custom-primary-soft-light": `rgba(${lightFill.join(", ")}, 0.14)`,
    "--custom-primary-foreground-light": ink(lightFill),
    "--custom-primary-text-light": toHex(darkenUntil(rgb, 4.5)),
  };
}

/** The default accent removes the overrides, so theme.css's hand-tuned values apply. */
export function applyAccent(
  hex: string,
  {
    root = document.documentElement,
    defaultAccent = DEFAULT_ACCENT,
  }: { root?: HTMLElement; defaultAccent?: string } = {},
): void {
  const reset = !isAccent(hex) || hex.toLowerCase() === defaultAccent.toLowerCase();
  const vars = accentVars(reset ? DEFAULT_ACCENT : hex);
  for (const [name, value] of Object.entries(vars)) {
    if (reset) root.style.removeProperty(name);
    else root.style.setProperty(name, value);
  }
}

function ink(fill: Rgb): string {
  const dark = toHex(mix(fill, 0, 0.88));
  const hex = toHex(fill);
  return contrastRatio(dark, hex) >= contrastRatio("#ffffff", hex) ? dark : "#ffffff";
}

function darkenUntil(rgb: Rgb, ratio: number): Rgb {
  for (let amount = 0; amount < 1; amount += 0.02) {
    const candidate = mix(rgb, 0, amount);
    if (contrastRatio(toHex(candidate), LIGHT_BACKGROUND) >= ratio) return candidate;
  }
  return [0, 0, 0];
}

function mix(rgb: Rgb, toward: number, amount: number): Rgb {
  return rgb.map((c) => Math.round(c + (toward - c) * amount)) as unknown as Rgb;
}
