/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Docker gateway (dev/compose.yaml) allows exactly these origins.
export const DEV_PORT = Number(process.env.CC_DEV_PORT ?? 5173);
export const PREVIEW_PORT = 4173;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: DEV_PORT, strictPort: true },
  preview: { port: PREVIEW_PORT, strictPort: true },
  // Pre-bundling rewrites @wterm/ghostty into .vite/deps, which breaks its
  // `new URL("../wasm/ghostty-vt.wasm", import.meta.url)` lookup.
  optimizeDeps: {
    exclude: ["@wterm/core", "@wterm/dom", "@wterm/ghostty", "@wterm/react"],
  },
  build: { target: "es2023", sourcemap: true },
  test: {
    name: "cc",
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    globals: true,
    setupFiles: ["src/test/setup.ts"],
  },
});
