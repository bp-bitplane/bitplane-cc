import { defineConfig, devices } from "@playwright/test";
import { DEV_PORT } from "./vite.config";

const baseURL = `http://localhost:${DEV_PORT}`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/globalSetup.ts",
  reporter: "list",
  // The specs open sessions in the one seeded plane and count its tabs, so they take turns.
  workers: 1,
  use: { baseURL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: { command: "pnpm dev", url: baseURL, reuseExistingServer: true },
});
