import { defineConfig, devices } from "@playwright/test";

const APP_URL = "http://localhost:3000";

/** Runs against `pnpm build`, because the service worker exists only there. */
export default defineConfig({
  testDir: "e2e",
  // Installing the app and downloading prices take most of it on a slow runner.
  timeout: 90_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "github" : "list",
  use: {
    ...devices["Pixel 7"],
    baseURL: APP_URL,
    locale: "hr-HR",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "pnpm start",
    url: APP_URL,
    reuseExistingServer: false,
  },
});
