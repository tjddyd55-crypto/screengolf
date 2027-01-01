import { expect, test } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"
import { loginAdminPage, loginAdminRequest } from "./helpers/admin-login"

const ARTIFACT_DIR = "/opt/cursor/artifacts"
const DISPLAY_1 = "/store/monthly-ranking-display"
const DISPLAY_2 = "/store/monthly-ranking-display-2"

const PUBLIC_DISPLAY_APIS = [
  "/api/display-state",
  "/api/display-state/display-2",
  "/api/monthly-ranking/current-month",
  "/api/monthly-ranking/last-month",
  "/api/store-ranking",
  "/api/club-display/ranking",
  "/api/club-display/rewards",
]

test.describe("admin auth rollback gate", () => {
  test("unauthenticated admin page redirects and admin API returns 401", async ({
    page,
    request,
  }) => {
    const redirected = await request.get("/admin/members", { maxRedirects: 0 })
    expect(redirected.status()).toBe(307)
    expect(redirected.headers().location).toContain("/admin/login")

    await page.goto("/admin/members")
    await expect(page).toHaveURL(/\/admin\/login/)
    await expect(page.getByRole("heading", { name: "관리자 로그인" })).toBeVisible()

    const members = await request.get("/api/admin/members")
    expect(members.status()).toBe(401)

    const devices = await request.get("/api/admin/display-devices")
    expect(devices.status()).toBe(401)

    const testSend = await request.post("/api/admin/member-expiry-sms/test-send", {
      data: { phone: "01000000000" },
    })
    expect(testSend.status()).toBe(401)
  })

  test("login opens admin pages and logout closes them again", async ({
    page,
    request,
  }) => {
    await loginAdminPage(page)
    await page.goto("/admin/members")
    await expect(page.getByRole("heading", { name: "회원관리" })).toBeVisible({
      timeout: 20_000,
    })

    await loginAdminRequest(request)
    const members = await request.get("/api/admin/members")
    expect(members.status()).toBe(200)

    await page.getByRole("button", { name: "로그아웃" }).click()
    await expect(page).toHaveURL(/\/admin\/login/, { timeout: 20_000 })

    await page.goto("/admin")
    await expect(page).toHaveURL(/\/admin\/login/)
  })

  test("display pages and public APIs stay available without login", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    const display1 = await page.goto(DISPLAY_1)
    expect(display1?.ok()).toBeTruthy()
    await expect(page.locator("body")).toBeVisible()
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "rollback-display-1-1920x1080.png"),
      fullPage: true,
    })

    const display2 = await page.goto(DISPLAY_2)
    expect(display2?.ok()).toBeTruthy()
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "rollback-display-2-1920x1080.png"),
      fullPage: true,
    })

    for (const apiPath of PUBLIC_DISPLAY_APIS) {
      const response = await request.get(apiPath)
      expect(response.status(), apiPath).toBe(200)
    }

    const heartbeat = await request.post("/api/club-display/heartbeat", {
      data: { unitCode: "display-1" },
    })
    expect(heartbeat.status()).toBe(401)
    const heartbeatJson = (await heartbeat.json()) as { error?: string }
    expect(heartbeatJson.error).toBe("승인된 전광판 기기가 아닙니다.")

    const cron = await request.post("/api/cron/store-sms/dispatch")
    expect([401, 503]).toContain(cron.status())
    const cronJson = (await cron.json()) as { error?: string }
    expect(cronJson.error).not.toBe("관리자 인증이 필요합니다.")
  })
})
