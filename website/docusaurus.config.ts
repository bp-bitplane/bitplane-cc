import type * as Preset from "@docusaurus/preset-classic";
import type { Config } from "@docusaurus/types";

const config: Config = {
  title: "bitplane Command Center",
  tagline: "One window for all your coding agents",
  favicon: "img/logo.png",
  future: { v4: true, faster: true },
  url: "https://cc.bitplane.cloud",
  baseUrl: "/",
  organizationName: "bp-bitplane",
  projectName: "bitplane-cc",
  onBrokenLinks: "throw",
  onBrokenAnchors: "throw",
  plugins: [
    () => ({
      name: "tailwind",
      configurePostCss: (options) => ({
        ...options,
        plugins: [...options.plugins, "@tailwindcss/postcss"],
      }),
    }),
  ],
  presets: [
    [
      "classic",
      {
        docs: false,
        blog: false,
        theme: { customCss: "./src/css/custom.css" },
      } satisfies Preset.Options,
    ],
  ],
  themeConfig: {
    colorMode: { defaultMode: "dark", respectPrefersColorScheme: true },
    navbar: {
      title: "Command Center",
      logo: { alt: "", src: "img/logo.png" },
      items: [
        { href: "https://bitplane.cloud", label: "bitplane", position: "right" },
        { href: "https://github.com/bp-bitplane/bitplane-cc", label: "GitHub", position: "right" },
      ],
    },
    footer: { copyright: `© ${new Date().getFullYear()} bitplane` },
  } satisfies Preset.ThemeConfig,
};

export default config;
