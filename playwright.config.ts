import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:3010",
    trace: "off",
  },
  webServer: {
    command: "npx next start --port 3010",
    url: "http://127.0.0.1:3010/admin/members",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      DATA_DIR: process.env.E2E_DATA_DIR ?? "./data/e2e-expiry-sms",
      STORE_SMS_ENABLED: "false",
      STORE_SMS_DRY_RUN: "true",
      STORE_SMS_CRON_SECRET: "e2e-cron-secret",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
})
