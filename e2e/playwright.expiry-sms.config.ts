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
    url: "http://127.0.0.1:3010/admin/members",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      DATA_DIR: process.env.E2E_DATA_DIR ?? "./data/e2e-expiry-sms",
      STORE_DB_PATH: `${process.env.E2E_DATA_DIR ?? "./data/e2e-expiry-sms"}/store.db`,
      STORE_SMS_ENABLED: "false",
      STORE_SMS_DRY_RUN: "true",
      ENABLE_STORE_DISPATCH: "0",
      STORE_ADMIN_IDS: process.env.STORE_ADMIN_IDS ?? "",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
})
