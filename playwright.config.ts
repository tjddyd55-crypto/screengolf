import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: "http://127.0.0.1:3000",
    headless: true,
  },
  webServer: {
    command: "npm run start",
    url: "http://127.0.0.1:3000/store/monthly-ranking-display",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      CLUB_API_USE_MOCK: "1",
      ADMIN_PASSWORD: "e2e-admin-password",
      ADMIN_SESSION_SECRET: "e2e-admin-session-secret",
      DATA_DIR: "/tmp/screengolf-e2e-data",
      STORE_DB_PATH: "/tmp/screengolf-e2e-data/store.db",
    },
  },
})
