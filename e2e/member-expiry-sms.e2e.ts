import { expect, test } from "@playwright/test"
import Database from "better-sqlite3"
import fs from "node:fs"
import path from "node:path"

const ARTIFACT_DIR = "/opt/cursor/artifacts/expiry-sms"

function kstDatePlusDays(days: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "01"
  const utc = Date.UTC(
    Number(read("year")),
    Number(read("month")) - 1,
    Number(read("day")) + days,
  )
  return new Date(utc).toISOString().slice(0, 10)
}

async function loginAdmin(page: import("@playwright/test").Page) {
  await page.goto("/admin/login")
  await page.locator('[name=username]').fill(process.env.EXPIRY_E2E_USERNAME ?? "demoadmin")
  await page.locator('[name=password]').fill(process.env.EXPIRY_E2E_PASSWORD ?? "DemoAdmin1234")
  await page.getByRole("button", { name: "로그인", exact: true }).click()
  await page.waitForURL("**/admin")
}

async function seed(request: {
  get: (url: string) => Promise<{ json: () => Promise<unknown> }>
  post: (url: string, options?: { data?: unknown }) => Promise<{ ok: () => boolean }>
  put: (url: string, options?: { data?: unknown }) => Promise<{ ok: () => boolean }>
}) {
  const plans = await request.get("/api/admin/plan-types?activeOnly=true")
  const planJson = (await plans.json()) as { data: Array<{ id: number; code: string }> }
  const morning = planJson.data.find((plan) => plan.code === "morning_flat")
  const night = planJson.data.find((plan) => plan.code === "night_flat")
  if (!morning || !night) throw new Error("plan types missing")
  const expiryInThreeDays = kstDatePlusDays(3)

  const existing = await request.get("/api/admin/members")
  const existingJson = (await existing.json()) as { data?: Array<{ phone?: string }> }
  const phones = new Set((existingJson.data ?? []).map((row) => row.phone))
  if (!phones.has("01011112222")) await request.post("/api/admin/members", {
    data: {
      name: "김오전",
      nickname: "오전왕",
      phone: "01011112222",
      plan_type_id: morning.id,
      expires_at: expiryInThreeDays,
      is_active: true,
    },
  })
  if (!phones.has("01033334444")) await request.post("/api/admin/members", {
    data: {
      name: "이야간",
      nickname: "야간왕",
      phone: "01033334444",
      plan_type_id: night.id,
      expires_at: expiryInThreeDays,
      is_active: true,
    },
  })
  if (!phones.has("01055556666")) await request.post("/api/admin/members", {
    data: {
      name: "박제외",
      phone: "01055556666",
      plan_type_id: morning.id,
      expires_at: expiryInThreeDays,
      expiry_sms_opt_out: true,
    },
  })

  await request.put("/api/admin/member-expiry-sms/settings", {
    data: {
      enabled: false,
      bank_name: "테스트은행",
      account_number: "000-0000-0000",
      account_holder: "테스트예금주",
      store_name: "일산 가자 24시 스크린 골프",
      store_phone: "031-000-0000",
      plans: [
        { plan_type_id: morning.id, extension_amount: 10000, message_template: null },
        { plan_type_id: night.id, extension_amount: 20000, message_template: null },
      ],
    },
  })
}

function seedHistoryRows() {
  const dataDir = process.env.E2E_DATA_DIR ?? process.env.DATA_DIR ?? path.join(process.cwd(), "data/e2e-expiry-sms")
  fs.mkdirSync(dataDir, { recursive: true })
  const dbPath = path.join(dataDir, "store.db")
  const db = new Database(dbPath)
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('member_expiry_sms_logs','member_expiry_sms_sends')").all() as Array<{ name: string }>
  if (tables.some((row) => row.name === "member_expiry_sms_logs")) db.exec("DELETE FROM member_expiry_sms_logs")
  if (tables.some((row) => row.name === "member_expiry_sms_sends")) db.exec("DELETE FROM member_expiry_sms_sends")
  const insertSend = db.prepare(
    `INSERT INTO member_expiry_sms_sends (
       member_id, expiry_date, rule_id, status, phone, member_name, plan_name,
       rule_name, message_body, message_type, error_message, dry_run
     ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  )
  const insertLog = db.prepare(
    `INSERT INTO member_expiry_sms_logs (
       send_id, member_id, expiry_date, rule_id, status, phone, member_name, plan_name,
       rule_name, message_body, message_type, exclusion_reason, error_message, dry_run
     ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  )

  const sentId = Number(
    insertSend.run(
      1,
      "2027-01-02",
      "sent",
      "01011112222",
      "김오전",
      "오전정액",
      "만기 3일 전 안내",
      "김오전님 안녕하세요. 만기 안내 테스트",
      "LMS",
      null,
    ).lastInsertRowid,
  )
  const failedId = Number(
    insertSend.run(
      2,
      "2027-01-02",
      "failed",
      "01033334444",
      "이야간",
      "야간정액",
      "만기 3일 전 안내",
      null,
      null,
      "필수 치환 값 누락: 계좌번호",
    ).lastInsertRowid,
  )
  const unknownId = Number(
    insertSend.run(
      1,
      "2027-01-03",
      "unknown",
      "01011112222",
      "김오전",
      "오전정액",
      "만기 3일 전 안내",
      "김오전님 안녕하세요.",
      "SMS",
      "알리고 응답을 확인하지 못했습니다. 자동 재발송하지 않습니다.",
    ).lastInsertRowid,
  )

  insertLog.run(
    sentId,
    1,
    "2027-01-02",
    "sent",
    "01011112222",
    "김오전",
    "오전정액",
    "만기 3일 전 안내",
    "김오전님 안녕하세요. 만기 안내 테스트",
    "LMS",
    null,
    null,
  )
  insertLog.run(
    failedId,
    2,
    "2027-01-02",
    "failed",
    "01033334444",
    "이야간",
    "야간정액",
    "만기 3일 전 안내",
    null,
    null,
    "missing_template_value",
    "필수 치환 값 누락: 계좌번호",
  )
  insertLog.run(
    null,
    3,
    "2027-01-02",
    "excluded",
    "01055556666",
    "박제외",
    "오전정액",
    "만기 3일 전 안내",
    null,
    null,
    "opt_out",
    "개별 수신 제외",
  )
  insertLog.run(
    unknownId,
    1,
    "2027-01-03",
    "unknown",
    "01011112222",
    "김오전",
    "오전정액",
    "만기 3일 전 안내",
    "김오전님 안녕하세요.",
    "SMS",
    null,
    "알리고 응답을 확인하지 못했습니다. 자동 재발송하지 않습니다.",
  )
  db.close()
}


test("admin expiry sms screens render and stay usable", async ({ page }) => {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
  await loginAdmin(page)
  await seed(page.request)

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/admin/members", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "정액회원" })).toBeVisible()
  await expect(page.getByRole("main").getByRole("link", { name: "만기 자동문자 설정" })).toBeVisible()
  await expect(page.getByRole("columnheader", { name: "자동문자" })).toBeVisible()
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "members-pc-1440.png"),
    fullPage: true,
  })

  await page.locator("table").getByRole("button", { name: "수정" }).first().click()
  await expect(page.getByText("만기 안내 자동문자 수신")).toBeVisible()
  await expect(page.getByText("최근 자동문자 발송일")).toBeVisible()
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "member-edit-pc-1440.png"),
    fullPage: true,
  })
  await page.getByRole("button", { name: "취소" }).click()

  await page.goto("/admin/members/expiry-sms", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "만기 자동문자 설정" })).toBeVisible()
  await expect(page.getByText("자동 발송 OFF")).toBeVisible()
  await expect(page.getByText("같은 날 따라잡기: 예를 들어")).toBeVisible()
  await expect(page.getByLabel("자동문자 발송 허용 시간 시작")).toBeVisible()
  await expect(page.getByText("제외/이월 불가")).toBeVisible()
  await page.getByLabel("실제 회원").selectOption({ index: 1 })
  await page.getByRole("button", { name: "미리보기" }).click()
  await expect(page.getByText("바이트")).toBeVisible()
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "settings-pc-1440.png"),
    fullPage: true,
  })

  await page.getByPlaceholder("관리자 본인 번호").fill("01099998888")
  await page.getByRole("button", { name: "테스트 발송" }).click()
  await expect(page.getByRole("heading", { name: "테스트 문자 발송 확인" })).toBeVisible()
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "test-send-confirm-pc-1440.png"),
    fullPage: true,
  })
  await page.getByRole("button", { name: "취소" }).click()

  await page.goto("/admin/members/expiry-sms/planned", {
    waitUntil: "domcontentloaded",
  })
  await expect(page.getByRole("heading", { name: "발송 예정" })).toBeVisible()
  await expect(page.getByText("다음 스케줄러")).toBeVisible()
  await expect(page.getByRole("cell", { name: "김오전", exact: true }).first()).toBeVisible()
  await expect(page.getByRole("button", { name: /오늘/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /내일/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /향후 7일/ })).toBeVisible()
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "upcoming-pc-1440.png"),
    fullPage: true,
  })

  seedHistoryRows()
  await page.goto("/admin/members/expiry-sms/history", {
    waitUntil: "domcontentloaded",
  })
  await expect(page.getByRole("heading", { name: "만기 자동문자 발송 내역" })).toBeVisible()
  await expect(page.locator("article span").filter({ hasText: /^성공$/ })).toBeVisible()
  await expect(page.locator("article span").filter({ hasText: /^실패$/ })).toBeVisible()
  await expect(page.locator("article span").filter({ hasText: /^제외$/ })).toBeVisible()
  await expect(page.locator("article span").filter({ hasText: /^확인 필요$/ })).toBeVisible()
  await expect(page.getByRole("button", { name: "확인 후 재발송" }).first()).toBeVisible()
  await page.getByRole("button", { name: "확인 후 재발송" }).first().click()
  await expect(page.getByRole("heading", { name: "재발송 확인" })).toBeVisible()
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "history-resend-confirm-pc-1440.png"),
    fullPage: true,
  })
  await page.getByRole("button", { name: "취소" }).click()
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "history-pc-1440.png"),
    fullPage: true,
  })

  await page.goto("/admin/sms/history", { waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "만기 자동문자" }).click()
  await expect(page.getByRole("cell", { name: "김오전" }).first()).toBeVisible()
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "sms-history-expiry-filter-pc-1440.png"),
    fullPage: true,
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/admin/members", { waitUntil: "domcontentloaded" })
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "members-mobile-390.png"),
    fullPage: true,
  })
  await page.goto("/admin/members/expiry-sms", { waitUntil: "domcontentloaded" })
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "settings-mobile-390.png"),
    fullPage: true,
  })
  await page.goto("/admin/members/expiry-sms/planned", {
    waitUntil: "domcontentloaded",
  })
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "upcoming-mobile-390.png"),
    fullPage: true,
  })
})

test("existing display pages still render", async ({ page }) => {
  await loginAdmin(page)
  await page.goto("/store/monthly-ranking-display")
  await expect(page.locator("body")).toBeVisible()
  await page.goto("/store/monthly-ranking-display-2")
  await expect(page.locator("body")).toBeVisible()
  await page.goto("/admin/sms")
  await expect(page.getByRole("heading", { name: "문자 발송" })).toBeVisible()
  await page.goto("/admin/sms/compose")
  await expect(page.locator("body")).toBeVisible()
})
