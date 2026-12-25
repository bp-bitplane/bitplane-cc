import { defineConfig, devices } from "@playwright/test";
import { DEV_PORT } from "./vite.config";

const baseURL = `http://localhost:${DEV_PORT}`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/globalSetup.ts",
  reporter: "list",
  use: { baseURL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: { command: "pnpm dev", url: baseURL, reuseExistingServer: true },
});
