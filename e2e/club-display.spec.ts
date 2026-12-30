import { expect, test } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

const ARTIFACT_DIR = "/opt/cursor/artifacts"

async function saveShot(
  page: import("@playwright/test").Page,
  name: string,
) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, name),
    fullPage: true,
  })
}

test.describe("club display screens", () => {
  test("existing ranking display still renders", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto("/store/monthly-ranking-display")
    await expect(page.getByText("우리 매장 순위")).toBeVisible({ timeout: 20_000 })
    await saveShot(page, "existing-ranking-1920x1080.png")
  })

  test("club qr preview at required resolutions", async ({ page }) => {
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(size)
      await page.goto("/store/club-preview/club_qr")
      await expect(page.getByText("일산 가자 24시 스크린 골프")).toBeVisible({
        timeout: 20_000,
      })
      await expect(page.getByText("방문하셨다면 QR 체크인!")).toBeVisible()
      await saveShot(
        page,
        `club-qr-${size.width}x${size.height}.png`,
      )
    }
  })

  test("club ranking and rewards previews", async ({ page }) => {
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(size)
      await page.goto("/store/club-preview/club_ranking")
      await expect(page.getByText("동호회 체크인 순위")).toBeVisible({
        timeout: 20_000,
      })
      await expect(page.getByText("일산골프사랑")).toBeVisible()
      await saveShot(page, `club-ranking-${size.width}x${size.height}.png`)
    }

    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(size)
      await page.goto("/store/club-preview/club_rewards")
      await expect(page.getByText("동호회 상품 달성 현황")).toBeVisible({
        timeout: 20_000,
      })
      await saveShot(page, `club-rewards-${size.width}x${size.height}.png`)
    }
  })

  test("proxy responses do not include api key or phone", async ({
    request,
  }) => {
    const ranking = await request.get("/api/club-display/ranking")
    const body = await ranking.text()
    expect(body).not.toContain("CLUB_API_KEY")
    expect(body).not.toMatch(/01[016789]-?\d{3,4}-?\d{4}/)
    expect(body).not.toContain("memberId")
  })
})
