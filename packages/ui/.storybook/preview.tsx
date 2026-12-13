import type { Decorator, Preview } from "@storybook/react-vite";
import { ACCENT_SWATCHES, applyAccent, DEFAULT_ACCENT } from "../src/accent";
import "./preview.css";

const withTheme: Decorator = (Story, { globals }) => {
  document.documentElement.dataset.theme = globals.theme;
  applyAccent(globals.accent);
  return <Story />;
};

const preview: Preview = {
  decorators: [withTheme],
  initialGlobals: { theme: "dark", accent: DEFAULT_ACCENT },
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
  },
  parameters: {
    layout: "padded",
    backgrounds: { disable: true },
    a11y: { test: "error" },
  },
};

export default preview;
