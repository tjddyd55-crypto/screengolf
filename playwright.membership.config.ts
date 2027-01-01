import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
  },
  webServer: {
    command: "npm start",
    url: "http://localhost:3000/api/health",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      ADMIN_CLUBS_E2E_USERNAME: process.env.ADMIN_CLUBS_E2E_USERNAME ?? "demoadmin",
      ADMIN_CLUBS_E2E_PASSWORD: process.env.ADMIN_CLUBS_E2E_PASSWORD ?? "DemoAdmin1234",
    },
  },
});
