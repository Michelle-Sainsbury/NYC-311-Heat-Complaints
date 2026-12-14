import { defineConfig, devices } from "@playwright/test";

const chromePath = process.env.CHROME_PATH; // optional: use an installed Chrome instead of Playwright's

export default defineConfig({
  testDir: "e2e",
  timeout: 60000,
  retries: 0,
  reporter: [["list"]],
  use: {
    timezoneId: "America/New_York",
    locale: "en-US"
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium", launchOptions: chromePath ? { executablePath: chromePath } : {} } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } }
  ],
  webServer: [
    { command: "node scripts/serve.mjs .. 4173", port: 4173, reuseExistingServer: true },
    { command: "node scripts/serve.mjs fixtures/baseline-7358af8 4174", port: 4174, reuseExistingServer: true },
    { command: "node scripts/serve.mjs fixtures/phase2-candidate 4175", port: 4175, reuseExistingServer: true }
  ]
});
