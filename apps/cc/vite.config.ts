import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Keep Rust errors visible in `tauri dev`.
  clearScreen: false,
  // The port of `devUrl` in tauri.conf.json.
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // Pre-bundling rewrites @wterm/ghostty into .vite/deps, which breaks its
  // `new URL("../wasm/ghostty-vt.wasm", import.meta.url)` lookup.
  optimizeDeps: {
    exclude: ["@wterm/core", "@wterm/dom", "@wterm/ghostty", "@wterm/react"],
  },
  build: { target: "safari18", sourcemap: true },
});
