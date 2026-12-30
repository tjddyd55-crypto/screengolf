import { expect, test, type APIRequestContext } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

const ARTIFACT_DIR = "/opt/cursor/artifacts"
const DISPLAY_1 = "/store/monthly-ranking-display"
const DISPLAY_2 = "/store/monthly-ranking-display-2"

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

async function createScene(
  request: APIRequestContext,
  unitCode: string,
  name: string,
  mode: string,
) {
  const res = await request.post(`/api/admin/display-units/${unitCode}/scenes`, {
    data: { name, mode },
  })
  const json = (await res.json()) as {
    success?: boolean
    data?: { id: number }
    error?: string
  }
  expect(res.ok(), json.error).toBeTruthy()
  expect(json.data?.id).toBeTruthy()
  return json.data!.id
}

async function applyScene(
  request: APIRequestContext,
  sceneId: number,
  unitCode: string,
) {
  const res = await request.post(`/api/admin/display-scenes/${sceneId}/apply`, {
    data: { unitCode },
  })
  expect(res.ok()).toBeTruthy()
}

test.describe("existing display URLs", () => {
  test("display-1 and display-2 keep ranking until a new scene is applied", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto(DISPLAY_1)
    await expect(page.getByText("우리 매장 순위")).toBeVisible({ timeout: 20_000 })
    await saveShot(page, "existing-ranking-1920x1080.png")

    await page.goto(DISPLAY_2)
    await expect(page.getByText("우리 매장 순위")).toBeVisible({ timeout: 20_000 })
  })

  test("admin can show club_qr on the existing display-1 URL", async ({
    page,
    request,
  }) => {
    const sceneId = await createScene(
      request,
      "display-1",
      "동호회 QR 체크인",
      "club_qr",
    )
    await applyScene(request, sceneId, "display-1")

    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(size)
      await page.goto(DISPLAY_1)
      await expect(page.getByText("일산 가자 24시 스크린 골프")).toBeVisible({
        timeout: 20_000,
      })
      await expect(page.getByText("방문하셨다면 QR 체크인!")).toBeVisible()
      await expect(page.locator("body")).not.toContainText("오전")
      await saveShot(page, `club-qr-${size.width}x${size.height}.png`)
    }
  })

  test("admin can show club ranking and rewards on the existing display-2 URL", async ({
    page,
    request,
  }) => {
    const rankingId = await createScene(
      request,
      "display-2",
      "동호회 체크인 순위",
      "club_ranking",
    )
    await applyScene(request, rankingId, "display-2")

    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto(DISPLAY_2)
    await expect(page.getByText("동호회 체크인 순위")).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByText("일산골프사랑 +1회")).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByText("이번 달 누적 체크인 87회!")).toBeVisible()
    await saveShot(page, "club-checkin-toast-1920x1080.png")

    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(size)
      await page.goto(`${DISPLAY_2}?mockClubs=1`)
      await expect(page.getByText("동호회 체크인 순위")).toBeVisible({
        timeout: 20_000,
      })
      await expect(page.getByText("일산골프사랑")).toBeVisible()
      if (size.width === 1920) {
        await saveShot(page, "club-ranking-1club-1920x1080.png")
      }

      await page.goto(`${DISPLAY_2}?mockClubs=10`)
      await page.waitForTimeout(400)
      await expect(page.getByText("동호회 체크인 순위")).toBeVisible({
        timeout: 20_000,
      })
      await expect(page.getByText("일산골프사랑")).toBeVisible()
      await saveShot(page, `club-ranking-${size.width}x${size.height}.png`)
      if (size.width === 1920) {
        await saveShot(page, "club-ranking-10clubs-1920x1080.png")
      }
    }

    const rewardsId = await createScene(
      request,
      "display-2",
      "동호회 상품 달성",
      "club_rewards",
    )
    await applyScene(request, rewardsId, "display-2")

    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(size)
      await page.goto(DISPLAY_2)
      await expect(page.getByText("동호회 상품 달성 현황")).toBeVisible({
        timeout: 20_000,
      })
      await saveShot(page, `club-rewards-${size.width}x${size.height}.png`)
    }
  })

  test("rotation plays through the existing display-2 URL", async ({
    page,
    request,
  }) => {
    const rankingList = await request.get(
      "/api/admin/display-units/display-2/scenes",
    )
    const rankingJson = (await rankingList.json()) as {
      data?: Array<{ id: number; mode: string }>
    }
    const clubRanking = rankingJson.data?.find(
      (scene) => scene.mode === "club_ranking",
    )
    const golfRanking = rankingJson.data?.find((scene) => scene.mode === "ranking")
    expect(clubRanking?.id).toBeTruthy()
    expect(golfRanking?.id).toBeTruthy()

    const save = await request.put("/api/admin/display-units/display-2/rotation", {
      data: {
        enabled: true,
        loopEnabled: true,
        skipEmpty: true,
        emergencyNoticePriority: true,
        items: [
          { sceneId: clubRanking!.id, enabled: true, durationSec: 20 },
          { sceneId: golfRanking!.id, enabled: true, durationSec: 20 },
        ],
      },
    })
    expect(save.ok()).toBeTruthy()

    const apply = await request.post(
      "/api/admin/display-units/display-2/rotation",
      { data: { action: "apply" } },
    )
    expect(apply.ok()).toBeTruthy()

    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto(DISPLAY_2)
    await expect(page.getByText("동호회 체크인 순위")).toBeVisible({
      timeout: 20_000,
    })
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
