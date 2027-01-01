import { defineConfig } from "@playwright/test"

import os from "node:os"
import fs from "node:fs"
import path from "node:path"
import { randomUUID } from "node:crypto"

const baseURL = "http://127.0.0.1:3417"
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gaja-display-"))
process.env.DISPLAY_TEST_ID ??= randomUUID()
process.env.DISPLAY_TEST_PASSWORD ??= randomUUID() + "Aa1"

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.QA_CHROME || undefined },
    headless: true,
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3417",
    url: baseURL + "/admin/login",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      CLUB_API_USE_MOCK: "1",
      APP_ENV: "test",
      APP_URL: baseURL,
      STORE_ADMIN_IDS: process.env.DISPLAY_TEST_ID,
      STORE_DB_PATH: path.join(dir, "store.db"),
      DATA_DIR: dir,
      RANKING_SNAPSHOT_JSON_PATH: path.join(dir, "ranking.json"),
      ENABLE_STORE_DISPATCH: "0",
      STORE_SMS_ENABLED: "false",
      SMS_MODE: "test",
      SG_ADMIN_ID: "",
      SG_ADMIN_PASSWORD: "",
      DISABLE_STORE_RANKING_FETCH: "1",
    },
  },
})
