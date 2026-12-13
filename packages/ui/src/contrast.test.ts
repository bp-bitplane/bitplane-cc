import { contrastRatio } from "./contrast";

describe("contrastRatio", () => {
  it("rates black on white at the WCAG maximum of 21", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 2);
  });

  it("puts #767676 on white just past the 4.5 AA threshold", () => {
    expect(contrastRatio("#767676", "#fff")).toBeCloseTo(4.54, 2);
  });

  it("is symmetric and 1 for identical colours", () => {
    expect(contrastRatio("#fff", "#767676")).toBeCloseTo(4.54, 2);
    expect(contrastRatio("#4cb8b4", "#4cb8b4")).toBe(1);
  });
});
