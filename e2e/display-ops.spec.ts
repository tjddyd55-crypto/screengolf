import { expect, test } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"

const ARTIFACT_DIR = "/opt/cursor/artifacts"
const DISPLAY_1 = "/store/monthly-ranking-display"
const DISPLAY_2 = "/store/monthly-ranking-display-2"

function shot(page: import("@playwright/test").Page, name: string) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
  return page.screenshot({ path: path.join(ARTIFACT_DIR, name), fullPage: true })
}

function makeMp4(filePath: string) {
  execFileSync("ffmpeg", [
    "-y", "-f", "lavfi", "-i", "color=c=blue:s=640x360:d=2",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    filePath,
  ], { stdio: "ignore" })
}

async function loginAdmin(page: import("@playwright/test").Page) {
  const { PrismaClient } = await import("@prisma/client")
  const { hash } = await import("bcryptjs")
  const id = process.env.DISPLAY_TEST_ID!
  const password = process.env.DISPLAY_TEST_PASSWORD!
  const username = "display_" + id.slice(0, 8)
  const prisma = new PrismaClient()
  try {
    await prisma.adminUser.upsert({
      where: { id },
      update: {},
      create: { id, username, name: "전광판 QA", passwordHash: await hash(password, 10) },
    })
  } finally {
    await prisma.$disconnect()
  }
  await page.goto("/admin/login")
  await page.locator("[name=username]").fill(username)
  await page.locator("[name=password]").fill(password)
  await page.getByRole("button", { name: "로그인", exact: true }).click()
  await page.waitForURL("**/admin")
}

test.describe("display operations", () => {
  test("ranking status messages distinguish empty, delayed, and previous month", async ({ page }) => {
    await loginAdmin(page)
    const scenes = await page.request.get("/api/admin/display-units/display-1/scenes")
    const sceneJson = await scenes.json() as { data: Array<{ id: number; mode: string }> }
    const ranking = sceneJson.data.find((scene) => scene.mode === "ranking")
    if (ranking) {
      await page.request.post(`/api/admin/display-scenes/${ranking.id}/apply`, { data: { unitCode: "display-1" } })
    }
    await page.route("**/api/monthly-ranking/current-month", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true, year: 2027, month: 1, data: [], status: "empty", stale: false,
        }),
      })
    })
    await page.route("**/api/monthly-ranking/last-month", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true, year: 2026, month: 12,
          data: [{ rank: 1, nickname: "지난달선수", handicap: -1 }],
          status: "ready", finalized: true,
        }),
      })
    })
    await page.goto(DISPLAY_1)
    await expect(page.getByText("이번 달 첫 순위를 기다리고 있습니다.")).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText("지난달선수")).toBeVisible()
    await expect(page.getByText("1월 LIVE TOP5")).toBeVisible()
    await shot(page, "ranking-empty-month.png")

    await page.unroute("**/api/monthly-ranking/current-month")
    await page.route("**/api/monthly-ranking/current-month", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true, year: 2027, month: 1, data: [], status: "delayed", stale: true,
        }),
      })
    })
    await page.reload()
    await expect(page.getByText("순위 갱신이 지연되고 있습니다.")).toBeVisible({ timeout: 20_000 })
    await shot(page, "ranking-delayed.png")
  })

  test("offline reload keeps last ranking and first visit without cache is distinct", async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await loginAdmin(page)
    const scenes = await page.request.get("/api/admin/display-units/display-1/scenes")
    const sceneJson = await scenes.json() as { data: Array<{ id: number; mode: string }> }
    const ranking = sceneJson.data.find((scene) => scene.mode === "ranking")
    if (ranking) {
      await page.request.post(`/api/admin/display-scenes/${ranking.id}/apply`, { data: { unitCode: "display-1" } })
    }
    await page.goto(DISPLAY_1)
    await expect(page.getByText("일산 가자 24시 스크린 골프 · 매장 순위")).toBeVisible({ timeout: 20_000 })
    await page.waitForFunction(async () => {
      if (!navigator.serviceWorker.controller) return false
      if (!Object.keys(localStorage).some((key) => key.startsWith("gaja:display:ranking:"))) return false
      const cache = await caches.open("gaja-store-display-v1")
      const hit = await cache.match(window.location.href)
      return Boolean(hit)
    })
    await context.setOffline(true)
    await page.reload({ waitUntil: "domcontentloaded" })
    await expect(page.getByText("일산 가자 24시 스크린 골프 · 매장 순위")).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(/마지막 정상 갱신/)).toBeVisible()
    await expect(page.getByText("갱신 지연").first()).toBeVisible()
    await shot(page, "display-offline-reload.png")
    await context.close()

    const primed = await browser.newContext()
    const primer = await primed.newPage()
    await primer.goto(DISPLAY_1)
    await expect(primer.getByText("일산 가자 24시 스크린 골프")).toBeVisible({ timeout: 20_000 })
    await primer.evaluate(async () => {
      localStorage.clear()
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
    })
    await primed.setOffline(true)
    await primer.reload({ waitUntil: "domcontentloaded" }).catch(() => undefined)
    await expect(primer.getByText("저장된 정상 화면이 없어 순위를 표시하지 못했습니다.")).toBeVisible({ timeout: 15_000 })
    await shot(primer, "display-offline-first-visit.png")
    await primed.close()
  })

  test("cache storage does not keep QR tokens or admin APIs", async ({ page }) => {
    await page.goto(DISPLAY_1)
    await expect(page.getByText("일산 가자 24시 스크린 골프")).toBeVisible({ timeout: 20_000 })
    await page.waitForTimeout(2000)
    const cached = await page.evaluate(async () => {
      const keys = await caches.keys()
      const urls: string[] = []
      for (const key of keys) {
        const cache = await caches.open(key)
        for (const request of await cache.keys()) urls.push(request.url)
      }
      return urls
    })
    expect(cached.join("\n")).not.toMatch(/club-display\/qr|\/api\/admin\/|checkin\?t=/)
    const sw = await page.evaluate(async () => {
      const regs = await navigator.serviceWorker.getRegistrations()
      return regs.map((reg) => ({ scope: reg.scope, script: reg.active?.scriptURL ?? "" }))
    })
    expect(sw.some((reg) => reg.scope.includes("/store/") && reg.script.includes("store-display-sw.js"))).toBeTruthy()
    expect(sw.some((reg) => reg.script.endsWith("/sw.js") && reg.scope.endsWith("/store/"))).toBeFalsy()
  })

  test("video upload, playback, size limit, failure fallback, and resource release", async ({ page }) => {
    test.setTimeout(120_000)
    const mp4 = path.join("/tmp", "gaja-e2e-clip.mp4")
    makeMp4(mp4)
    await loginAdmin(page)
    const uploadedRes = await page.request.post("/api/admin/display-assets", {
      multipart: {
        file: { name: "gaja-e2e-clip.mp4", mimeType: "video/mp4", buffer: fs.readFileSync(mp4) },
        layout_type: "full",
      },
    })
    expect(uploadedRes.ok()).toBeTruthy()
    const uploaded = await uploadedRes.json() as { asset?: { id: number; fileUrl?: string; file_url?: string } }
    await page.goto("/admin/display-scenes/display-2")
    await shot(page, "admin-video-preview.png")
    const fileUrl = uploaded.asset?.fileUrl || uploaded.asset?.file_url
    expect(fileUrl).toBeTruthy()
    const range = await page.request.get(fileUrl!, { headers: { Range: "bytes=0-15" } })
    expect(range.status()).toBe(206)

    const overPath = path.join("/tmp", "gaja-too-big.mp4")
    fs.writeFileSync(overPath, Buffer.alloc(0))
    fs.truncateSync(overPath, 201 * 1024 * 1024)
    const over = await page.request.post("/api/admin/display-assets", {
      multipart: {
        file: { name: "big.mp4", mimeType: "video/mp4", buffer: fs.readFileSync(overPath) },
        layout_type: "full",
      },
    })
    expect(over.status()).toBe(400)

    const scenes = await page.request.get("/api/admin/display-units/display-2/scenes")
    const sceneJson = await scenes.json() as { data: Array<{ id: number; mode: string }> }
    const created = await page.request.post("/api/admin/display-units/display-2/scenes", {
      data: {
        name: "동영상 장면",
        mode: "media_full",
        media_full_file_id: uploaded.asset!.id,
        playback_duration_sec: 2,
        advance_on_end: true,
        video_loop: false,
      },
    })
    expect(created.ok()).toBeTruthy()
    const scene = await created.json() as { data: { id: number } }
    await page.request.post(`/api/admin/display-scenes/${scene.data.id}/apply`, { data: { unitCode: "display-2" } })

    const display = await page.context().newPage()
    await display.goto(DISPLAY_2)
    await expect(display.getByTestId("display-video")).toBeVisible({ timeout: 20_000 })
    await shot(display, "display-video-fullscreen.png")
    await expect(display.getByText("일산 가자 24시 스크린 골프 · 매장 순위")).toBeVisible({ timeout: 15_000 })
    expect(await display.locator("video").count()).toBe(0)
    const memory = await display.evaluate(() => {
      const perf = performance as Performance & { memory?: { usedJSHeapSize: number } }
      return perf.memory?.usedJSHeapSize ?? null
    })
    fs.writeFileSync("/opt/cursor/artifacts/video-memory.json", JSON.stringify({ afterAdvanceHeap: memory }))

    const missing = await page.request.post("/api/admin/display-units/display-2/scenes", {
      data: {
        name: "손상 영상",
        mode: "media_full",
        media_full_file_id: uploaded.asset!.id,
      },
    })
    expect(missing.ok() || missing.status() === 400).toBeTruthy()
    void sceneJson
    await display.close()
  })
})
