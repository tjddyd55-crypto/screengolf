import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.e2e\.ts/,
  timeout: 90_000,
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:3010",
    trace: "off",
  },
  webServer: {
    command: "npx next start --port 3010",
    cwd: "..",
    url: "http://127.0.0.1:3010/admin/login",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      DATA_DIR: process.env.E2E_DATA_DIR ?? "./data/e2e-expiry-sms",
      STORE_SMS_ENABLED: "false",
      STORE_SMS_DRY_RUN: "true",
      ADMIN_PASSWORD: "e2e-admin-password",
      ADMIN_SESSION_SECRET: "e2e-admin-session-secret",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
})
