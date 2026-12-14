// @vitest-environment jsdom
import { applyAccent } from "./accent";

describe("applyAccent", () => {
  it("sets both themes' overrides for a custom accent", () => {
    const root = document.createElement("div");
    applyAccent("#ff8a4c", { root });
    expect(root.style.getPropertyValue("--custom-primary-dark")).toBe("#ff8a4c");
    expect(root.style.getPropertyValue("--custom-primary-light")).not.toBe("");
  });

  it("clears the overrides for the default accent, so theme.css's hand-tuned values apply", () => {
    const root = document.createElement("div");
    applyAccent("#ff8a4c", { root });
    applyAccent("#4CB8B4", { root });
    expect(root.getAttribute("style") ?? "").toBe("");
  });

  it("treats an invalid value like the default", () => {
    const root = document.createElement("div");
    applyAccent("#ff8a4c", { root });
    applyAccent("teal", { root });
    expect(root.getAttribute("style") ?? "").toBe("");
  });
});
