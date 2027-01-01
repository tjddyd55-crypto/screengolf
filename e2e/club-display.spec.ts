import { expect, test as base, type APIRequestContext } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

import { PrismaClient } from "@prisma/client"
import { hash } from "bcryptjs"

const ARTIFACT_DIR = path.resolve("test-results/display")
const test = base.extend<{ admin: import("@playwright/test").Page }>({
  admin: async ({ browser, baseURL }, provide) => {
    const url = new URL(process.env.DATABASE_URL ?? "")
    if (!["127.0.0.1", "localhost"].includes(url.hostname) || !url.pathname.endsWith("_test") ||
        process.env.APP_ENV !== "test" || baseURL !== "http://127.0.0.1:3417") {
      throw new Error("Local migrated *_test database and APP_ENV=test required")
    }
    const id = process.env.DISPLAY_TEST_ID!
    const password = process.env.DISPLAY_TEST_PASSWORD!
    const username = "display_" + id.slice(0,8)
    const prisma = new PrismaClient()
    try {
      await prisma.adminUser.upsert({ where:{id}, update:{}, create:{
        id, username, name:"전광판 QA", passwordHash:await hash(password,10),
      }})
    } finally {
      await prisma.$disconnect()
    }
    const page = await browser.newPage({baseURL})
    try {
      await page.goto("/admin/login")
      await page.locator('[name=username]').fill(username)
      await page.locator('[name=password]').fill(password)
      await page.getByRole("button", {name:"로그인",exact:true}).click()
      await page.waitForURL("**/admin")
      await provide(page)
    } finally {
      await page.close()
    }
  },
  request: async ({ admin }, provide) => provide(admin.request),
})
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
    await expect(page.getByText("일산 가자 24시 스크린 골프 · 매장 순위")).toBeVisible({ timeout: 20_000 })
    await saveShot(page, "existing-ranking-1920x1080.png")

    await page.goto(DISPLAY_2)
    await expect(page.getByText("일산 가자 24시 스크린 골프 · 매장 순위")).toBeVisible({ timeout: 20_000 })
  })

  test("unenrolled browsers cannot see the live QR", async ({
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

    const qr = await request.get("/api/club-display/qr")
    const body = await qr.text()
    expect(qr.status()).toBe(401)
    expect(body).not.toContain("checkinUrl")
    expect(body).not.toContain("token")

    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto(DISPLAY_1)
    await expect(page.getByText("입구 전광판 등록이 필요합니다")).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByTestId("pairing-code")).toBeVisible()
    await expect(page.getByText("방문하셨다면 QR 체크인!")).toHaveCount(0)
    await saveShot(page, "pairing-screen-1920x1080.png")
  })

  test("pending cap shows a Korean retry message and admin can clear it", async ({
    admin,
    page,
    request,
  }) => {
    const purged = await request.post("/api/admin/display-enrollments", {
      data: { action: "purge_pending" },
    })
    expect(purged.ok()).toBeTruthy()

    for (let i = 0; i < 2; i += 1) {
      const started = await request.post("/api/club-display/enroll/start", {
        data: { unitCode: "display-1", label: `외부 ${i + 1}` },
      })
      expect(started.ok()).toBeTruthy()
    }

    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto(DISPLAY_1)
    await expect(page.getByTestId("pairing-blocked-message")).toContainText(
      "등록 요청이 많습니다",
      { timeout: 20_000 },
    )
    await expect(page.getByText("--------")).toHaveCount(0)
    await saveShot(page, "pairing-cap-blocked-1920x1080.png")

    await admin.goto("/admin/display-devices")
    await expect(admin.getByRole("button", { name: "대기 요청 모두 삭제" })).toBeVisible({
      timeout: 20_000,
    })
    await admin.getByRole("button", { name: "대기 요청 모두 삭제" }).click()
    await expect(admin.getByText("대기 중인 등록 요청이 없습니다")).toBeVisible({
      timeout: 20_000,
    })

    await page.goto(DISPLAY_1)
    await expect(page.getByTestId("pairing-code")).toHaveText(/^[A-Z0-9]{8}$/, {
      timeout: 20_000,
    })
  })

  test("approved device can show club_qr and revoked device loses it", async ({
    admin,
    page,
    request,
  }) => {
    const purged = await request.post("/api/admin/display-enrollments", {
      data: { action: "purge_pending" },
    })
    expect(purged.ok()).toBeTruthy()
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto(DISPLAY_1)
    await expect(page.getByTestId("pairing-code")).toHaveText(/^[A-Z0-9]{8}$/, {
      timeout: 20_000,
    })
    const pairingCode = (await page.getByTestId("pairing-code").innerText()).trim()
    expect(pairingCode).toMatch(/^[A-Z0-9]{8}$/)


    const list = await request.get("/api/admin/display-enrollments")
    const listJson = (await list.json()) as {
      data?: { devices: Array<{ id: string; status: string }> }
    }
    const pending = listJson.data?.devices.find((device) => device.status === "pending")
    expect(pending?.id).toBeTruthy()
    expect(JSON.stringify(listJson)).not.toContain(pairingCode)

    const blindApprove = await request.post(
      `/api/admin/display-enrollments/${pending!.id}`,
      { data: { action: "approve" } },
    )
    expect(blindApprove.status()).toBe(400)

    await admin.goto("/admin/display-devices")
    await expect(admin.getByText("QR 기기 등록")).toBeVisible({ timeout: 20_000 })
    await expect(admin.getByLabel("입구 PC 등록 코드")).toBeVisible()
    await expect(admin.getByText("대기").first()).toBeVisible()
    await expect(admin.getByRole("button", { name: "승인", exact: true })).toHaveCount(0)
    await expect(admin.locator("body")).not.toContainText(pairingCode)
    await saveShot(admin, "admin-devices-pending-1920x1080.png")

    await admin.getByLabel("입구 PC 등록 코드").fill("WRONGCOD")
    await admin.getByRole("button", { name: "코드로 승인" }).click()
    await expect(admin.getByText("등록 코드가 일치하지 않습니다.")).toBeVisible()

    await admin.getByLabel("입구 PC 등록 코드").fill(pairingCode)
    await admin.getByLabel("승인할 전광판").selectOption("display-1")
    await admin.getByRole("button", { name: "코드로 승인" }).click()
    await expect(admin.getByText("승인됨")).toBeVisible({ timeout: 20_000 })
    await saveShot(page, "admin-devices-approved-1920x1080.png")

    await page.goto(DISPLAY_1)
    await expect(page.getByText("방문하셨다면 QR 체크인!")).toBeVisible({
      timeout: 20_000,
    })

    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(size)
      await page.goto(DISPLAY_1)
      await expect(page.getByText("방문하셨다면 QR 체크인!")).toBeVisible({
        timeout: 20_000,
      })
      await expect(page.locator("body")).not.toContainText("오전")
      await saveShot(page, `club-qr-${size.width}x${size.height}.png`)
    }

    const revoke = await request.post(
      `/api/admin/display-enrollments/${pending!.id}`,
      { data: { action: "revoke" } },
    )
    expect(revoke.ok()).toBeTruthy()
    await page.goto(DISPLAY_1)
    await expect(page.getByText("입구 전광판 등록이 필요합니다")).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByText("방문하셨다면 QR 체크인!")).toHaveCount(0)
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
    await expect(page.getByText("축하합니다!")).toBeVisible({ timeout: 20_000 })
    await saveShot(page, "club-achievement-1920x1080.png")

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
