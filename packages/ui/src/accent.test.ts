import { ACCENT_SWATCHES, accentVars, DEFAULT_ACCENT, LIGHT_BACKGROUND } from "./accent";
import { contrastRatio } from "./contrast";

describe("accentVars", () => {
  it("derives the dark set the way cc always has", () => {
    expect(accentVars("#FF8A4C")).toMatchObject({
      "--custom-primary-dark": "#ff8a4c",
      "--custom-primary-hover-dark": "#ff9c67",
      "--custom-primary-soft-dark": "rgba(255, 138, 76, 0.14)",
      "--custom-primary-foreground-dark": "#1f1109",
      "--custom-primary-text-dark": "#ffd6c0",
    });
  });

  const accents = [DEFAULT_ACCENT, ...ACCENT_SWATCHES];

  it.each(accents)("keeps %s visible and readable on the dark background", (hex) => {
    const vars = accentVars(hex);
    expect(contrastRatio(vars["--custom-primary-dark"] as string, "#000")).toBeGreaterThanOrEqual(
      3,
    );
    expect(
      contrastRatio(vars["--custom-primary-text-dark"] as string, "#000"),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it.each(accents)("keeps %s visible as a fill on the light background (3:1)", (hex) => {
    const fill = accentVars(hex)["--custom-primary-light"] as string;
    expect(contrastRatio(fill, LIGHT_BACKGROUND)).toBeGreaterThanOrEqual(3);
  });

  it.each(accents)("keeps %s readable as text on the light background (4.5:1)", (hex) => {
    const text = accentVars(hex)["--custom-primary-text-light"] as string;
    expect(contrastRatio(text, LIGHT_BACKGROUND)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(accents)("puts readable ink on the %s fill in both themes (4.5:1)", (hex) => {
    const vars = accentVars(hex);
    for (const theme of ["dark", "light"]) {
      const fill = vars[`--custom-primary-${theme}`] as string;
      const ink = vars[`--custom-primary-foreground-${theme}`] as string;
      expect(contrastRatio(ink, fill)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
