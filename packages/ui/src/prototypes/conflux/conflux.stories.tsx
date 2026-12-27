// PROTOTYPE (bp-bitplane/bitplane-cc#130), throwaway: what does Conflux look like, roughly?
// Three variants of the whole app on fake data, switchable via `?variant=A|B|C` and `?scene=` on the
// story's own page (iframe.html). Never merge this; it lives on the alfonz/conflux-prototype branch.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { PrototypeBar } from "./shared";
import { type Scene, useProto } from "./state";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

const meta: Meta = {
  title: "Prototypes/Conflux",
  parameters: { layout: "fullscreen", a11y: { test: "off" } },
};
export default meta;

const VARIANTS = [
  { key: "A", name: "Chat", render: VariantA },
  { key: "B", name: "Desk", render: VariantB },
  { key: "C", name: "Team list", render: VariantC },
];

export const Draft: StoryObj = { render: () => <Prototype /> };

function Prototype() {
  const params = new URLSearchParams(location.search);
  const [variant, setVariant] = useState(params.get("variant") ?? "C");
  const p = useProto((params.get("scene") as Scene | null) ?? "new");
  const Variant = VARIANTS.find((v) => v.key === variant)?.render ?? VariantA;

  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set("variant", variant);
    if (p.scene) url.searchParams.set("scene", p.scene);
    else url.searchParams.delete("scene");
    history.replaceState(null, "", url);
  }, [variant, p.scene]);

  return (
    <div className="fixed inset-0 flex flex-col bg-background">
      <Variant p={p} />
      <PrototypeBar p={p} variants={VARIANTS} current={variant} onChange={setVariant} />
    </div>
  );
}
