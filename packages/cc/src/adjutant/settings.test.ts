import type { AdjutantOptions, AdjutantSettings } from "../clients/adjutant";
import type { Picked } from "./composing";
import { composerSettings } from "./settings";

const OPTIONS: AdjutantOptions = {
  models: [
    { value: "default", displayName: "Default (recommended)" },
    { value: "opus", displayName: "Opus", supportedEffortLevels: ["low", "max"] },
    { value: "haiku", displayName: "Haiku", supportedEffortLevels: [] },
    "junk",
  ],
  efforts: ["low", "high", "max"],
  permissionModes: [
    { value: "default", label: "Ask", offerWith: ["plan"] },
    { value: "plan", label: "Plan", offerWith: [] },
  ],
  commands: [],
};

const show = (session: AdjutantSettings, picked: Picked = {}) => {
  const picks: Picked[] = [];
  const settings = composerSettings(OPTIONS, session, picked, (p) => picks.push(p));
  const of = (label: string) => settings.find((s) => s.label === label);
  return { of, picks };
};

it("offers what the agent reported, and its own default for the model and effort", () => {
  const { of } = show({});
  expect(of("Model")).toMatchObject({ value: "Default", options: ["Default", "Opus", "Haiku"] });
  expect(of("Reasoning effort")).toMatchObject({ options: ["Default", "Low", "High", "Max"] });
});

it("names the actual permission mode, without a default once it is known", () => {
  expect(show({}).of("Permission mode")).toMatchObject({ value: "Default" });
  expect(show({ permissionMode: "plan" }).of("Permission mode")).toMatchObject({
    value: "Plan",
    options: ["Ask", "Plan"],
  });
});

it("shows and warns about the mode that never asks, which isn't on offer", () => {
  expect(show({ permissionMode: "bypassPermissions" }).of("Permission mode")).toMatchObject({
    value: "bypassPermissions",
    warn: true,
  });
});

it("offers the efforts of the picked model, and none for a model without any", () => {
  expect(show({ model: "opus" }).of("Reasoning effort")).toMatchObject({
    options: ["Default", "Low", "Max"],
  });
  expect(show({ model: "opus" }, { model: "haiku" }).of("Reasoning effort")).toBeUndefined();
});

it("gives up an effort that the next model doesn't have", () => {
  const { of, picks } = show({ effort: "high" });
  of("Model")?.onChange("Opus");
  of("Permission mode")?.onChange("Ask");
  expect(picks).toEqual([{ model: "opus", effort: null }, { permissionMode: "default" }]);
});
