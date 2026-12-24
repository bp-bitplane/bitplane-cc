import type { Decorator, Preview } from "@storybook/react-vite";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { ACCENT_SWATCHES, applyAccent, DEFAULT_ACCENT } from "../src/accent";
import "./preview.css";

const withTheme: Decorator = (Story, { globals }) => {
  document.documentElement.dataset.theme = globals.theme;
  applyAccent(globals.accent);
  return <Story />;
};

const preview: Preview = {
  decorators: [withTheme],
  initialGlobals: { theme: "dark", accent: DEFAULT_ACCENT, harness: "claude" },
  globalTypes: {
    theme: {
      description: "Theme",
      toolbar: {
        title: "Theme",
        icon: "mirror",
        items: [
          { value: "dark", title: "Dark" },
          { value: "light", title: "Light" },
        ],
        dynamicTitle: true,
      },
    },
    accent: {
      description: "Accent",
      toolbar: {
        title: "Accent",
        icon: "paintbrush",
        items: [DEFAULT_ACCENT, ...ACCENT_SWATCHES].map((hex) => ({ value: hex, title: hex })),
        dynamicTitle: true,
      },
    },
    harness: {
      description: "Harness of the Adjutant tab's conversation",
      toolbar: {
        title: "Harness",
        icon: "user",
        items: [
          { value: "claude", title: "Claude Code" },
          { value: "codex", title: "Codex" },
          { value: "opencode", title: "OpenCode" },
        ],
        dynamicTitle: true,
      },
    },
  },
  parameters: {
    layout: "padded",
    viewport: {
      options: {
        ...MINIMAL_VIEWPORTS,
        ccWindow: { name: "cc window 1280×800", styles: { width: "1280px", height: "800px" } },
        ccSmall: { name: "cc window 1024×700", styles: { width: "1024px", height: "700px" } },
        ccLarge: { name: "cc window 1600×1000", styles: { width: "1600px", height: "1000px" } },
      },
    },
    backgrounds: { disable: true },
    a11y: { test: "error" },
  },
};

export default preview;
