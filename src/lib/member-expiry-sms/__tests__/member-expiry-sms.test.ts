import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const tempDirs: string[] = []
let closeDbForTests: (() => void) | null = null

function kstDate(isoUtc: string): Date {
  return new Date(isoUtc)
}

async function loadApp() {
  if (closeDbForTests) {
    closeDbForTests()
    closeDbForTests = null
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "expiry-sms-"))
  tempDirs.push(dir)
  vi.resetModules()
  process.env.STORE_DB_PATH = path.join(dir, "store.db")
  process.env.DATA_DIR = dir
  process.env.STORE_SMS_ENABLED = "false"
  process.env.STORE_SMS_DRY_RUN = "true"

  const sqlite = await import("@/lib/db/sqlite")
  const members = await import("@/lib/db/store-members")
  const plans = await import("@/lib/db/store-plan-types")
  const expiryDb = await import("@/lib/db/member-expiry-sms")
  const dispatcher = await import("@/lib/member-expiry-sms/dispatcher")
  const sender = await import("@/lib/member-expiry-sms/sender")
  const kst = await import("@/lib/member-expiry-sms/kst")
  const template = await import("@/lib/member-expiry-sms/template")
  const upcoming = await import("@/lib/member-expiry-sms/upcoming")
  closeDbForTests = sqlite.closeDbForTests
  sqlite.getDb()
  return {
    ...members,
    ...plans,
    ...expiryDb,
    ...dispatcher,
    ...sender,
    ...kst,
    ...template,
    ...upcoming,
    sqlite,
  }
}

function fillRequiredSettings(
  app: Awaited<ReturnType<typeof loadApp>>,
  enabled = true,
) {
  app.updateMemberExpirySmsSettings({
    enabled,
    bank_name: "테스트은행",
    account_number: "000-0000-0000",
    account_holder: "테스트예금주",
    store_name: "일산 가자 24시 스크린 골프",
    store_phone: "031-000-0000",
  })
  const morning = app.getPlanTypeByCode("morning_flat")
  const night = app.getPlanTypeByCode("night_flat")
  if (morning) {
    app.upsertMemberExpirySmsPlanSetting({
      plan_type_id: morning.id,
      extension_amount: 10000,
      message_template: null,
    })
  }
  if (night) {
    app.upsertMemberExpirySmsPlanSetting({
      plan_type_id: night.id,
      extension_amount: 20000,
      message_template: "야간 {이름} {요금제} {연장금액} {만기일}",
    })
  }
}

function createTestMember(
  app: Awaited<ReturnType<typeof loadApp>>,
  input: {
    name: string
    phone?: string | null
    planCode?: string
    expiresAt: string | null
    active?: boolean
    optOut?: boolean
  },
) {
  const plan = app.getPlanTypeByCode(input.planCode ?? "morning_flat")
  if (!plan) throw new Error("plan missing")
  return app.createMember({
    name: input.name,
    phone: input.phone === undefined ? "01012345678" : input.phone,
    plan_type_id: plan.id,
    expires_at: input.expiresAt,
    is_active: input.active ?? true,
    expiry_sms_opt_out: input.optOut ?? false,
  })
}

describe("member expiry sms", () => {
  afterEach(() => {
    if (closeDbForTests) {
      closeDbForTests()
      closeDbForTests = null
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) fs.rmSync(dir, { recursive: true, force: true })
    }
    vi.restoreAllMocks()
  })

  it("defaults to OFF with a 3-day 10:00 KST rule and empty account fields", async () => {
    const app = await loadApp()
    const settings = app.getMemberExpirySmsSettings()
    const rules = app.listMemberExpirySmsRules()
    expect(settings.enabled).toBe(false)
    expect(settings.bank_name).toBe("")
    expect(settings.account_number).toBe("")
    expect(rules).toHaveLength(1)
    expect(rules[0]?.offset_days).toBe(3)
    expect(rules[0]?.send_hour).toBe(10)
    expect(rules[0]?.offset_kind).toBe("before")
    expect(settings.send_window_start_hour).toBe(9)
    expect(settings.send_window_end_hour).toBe(20)
  })

  it("selects members 3 days before expiry at 10:00 KST", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    const target = createTestMember(app, {
      name: "김만기",
      expiresAt: "2027-01-02",
    })
    createTestMember(app, { name: "이미만료", expiresAt: "2026-12-01" })
    const sent: string[] = []
    app.setExpirySmsSenderForTests(async (input) => {
      sent.push(input.to)
      return {
        success: true,
        provider: "aligo",
        dryRun: true,
        messageId: "mock-1",
        errorCode: null,
        errorMessage: null,
        requestSummary: {},
        responseSummary: {},
      }
    })

    // 2026-12-30 10:00 KST = 2026-12-30 01:00 UTC, expiry 2027-01-02 is 3 days later
    const result = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(result.sent).toBe(1)
    expect(sent).toEqual(["01012345678"])
    const logs = app.listMemberExpirySmsLogs()
    expect(logs.some((row) => row.member_name === target.name && row.status === "sent")).toBe(
      true,
    )
    expect(logs.find((row) => row.status === "sent")?.message_body).toContain("김만기")
    expect(logs.find((row) => row.status === "sent")?.message_body).toContain("2027-01-02")
    expect(logs.find((row) => row.status === "sent")?.message_body).toContain("테스트은행")
    expect(logs.find((row) => row.status === "sent")?.message_body).toContain("10,000")
  })

  it("uses a 7-day rule after the admin changes the offset", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    const rule = app.listMemberExpirySmsRules()[0]!
    app.updateMemberExpirySmsRule(rule.id, { offset_days: 7 })
    createTestMember(app, { name: "칠일전", expiresAt: "2027-01-06" })
    createTestMember(app, { name: "삼일전", expiresAt: "2027-01-02" })
    app.setExpirySmsSenderForTests(async () => ({
      success: true,
      provider: "aligo",
      dryRun: true,
      messageId: "mock",
      errorCode: null,
      errorMessage: null,
      requestSummary: {},
      responseSummary: {},
    }))
    const result = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(result.sent).toBe(1)
    expect(app.listMemberExpirySmsLogs()[0]?.member_name).toBe("칠일전")
  })

  it("sends on the expiry day and after expiry only when that rule is enabled", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    app.createMemberExpirySmsRule({
      name: "당일",
      enabled: true,
      offset_kind: "on",
      offset_days: 0,
      send_hour: 10,
      send_minute: 0,
      target_all_plans: true,
      plan_type_ids: [],
      message_template: "{이름} 당일 {만기일}",
    })
    const afterRule = app.createMemberExpirySmsRule({
      name: "만기후",
      enabled: false,
      offset_kind: "after",
      offset_days: 1,
      send_hour: 10,
      send_minute: 0,
      target_all_plans: true,
      plan_type_ids: [],
      message_template: "{이름} 만료후",
    })
    createTestMember(app, { name: "당일회원", expiresAt: "2026-12-30" })
    createTestMember(app, { name: "어제만료", expiresAt: "2026-12-29" })
    const bodies: string[] = []
    app.setExpirySmsSenderForTests(async (input) => {
      bodies.push(input.message)
      return {
        success: true,
        provider: "aligo",
        dryRun: true,
        messageId: "mock",
        errorCode: null,
        errorMessage: null,
        requestSummary: {},
        responseSummary: {},
      }
    })
    const first = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(first.sent).toBe(1)
    expect(bodies).toEqual(["당일회원 당일 2026-12-30"])

    app.updateMemberExpirySmsRule(afterRule.id, { enabled: true })
    const second = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(second.sent).toBe(1)
    expect(bodies).toContain("어제만료 만료후")
  })

  it("honors a changed send time", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    const rule = app.listMemberExpirySmsRules()[0]!
    app.updateMemberExpirySmsRule(rule.id, { send_hour: 15, send_minute: 30 })
    createTestMember(app, { name: "시간변경", expiresAt: "2027-01-02" })
    app.setExpirySmsSenderForTests(async () => ({
      success: true,
      provider: "aligo",
      dryRun: true,
      messageId: "mock",
      errorCode: null,
      errorMessage: null,
      requestSummary: {},
      responseSummary: {},
    }))
    const tooEarly = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(tooEarly.sent).toBe(0)
    const onTime = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T06:30:00.000Z"),
    )
    expect(onTime.sent).toBe(1)
  })

  it("uses plan-specific amount and template", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    createTestMember(app, {
      name: "야간회원",
      planCode: "night_flat",
      expiresAt: "2027-01-02",
    })
    app.setExpirySmsSenderForTests(async () => ({
      success: true,
      provider: "aligo",
      dryRun: true,
      messageId: "mock",
      errorCode: null,
      errorMessage: null,
      requestSummary: {},
      responseSummary: {},
    }))
    await app.dispatchDueMemberExpirySms(kstDate("2026-12-30T01:00:00.000Z"))
    const body = app.listMemberExpirySmsLogs()[0]?.message_body ?? ""
    expect(body).toContain("야간회원")
    expect(body).toContain("야간정액")
    expect(body).toContain("20,000")
  })

  it("excludes missing phone, inactive, opt-out, and already renewed members", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    createTestMember(app, {
      name: "번호없음",
      phone: null,
      expiresAt: "2027-01-02",
    })
    createTestMember(app, {
      name: "비활성",
      active: false,
      expiresAt: "2027-01-02",
    })
    createTestMember(app, {
      name: "수신제외",
      optOut: true,
      expiresAt: "2027-01-02",
    })
    const renewed = createTestMember(app, {
      name: "연장완료",
      expiresAt: "2027-01-02",
    })
    app.updateMember(renewed.id, { expires_at: "2027-02-01" })
    app.setExpirySmsSenderForTests(async () => {
      throw new Error("should not send")
    })
    const result = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(result.sent).toBe(0)
    const reasons = app
      .listMemberExpirySmsLogs({ status: "excluded" })
      .map((row) => row.exclusion_reason)
    expect(reasons).toEqual(
      expect.arrayContaining(["no_phone", "inactive", "opt_out"]),
    )
  })

  it("sends again after expiry date changes to a new cycle", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    const member = createTestMember(app, {
      name: "재주기",
      expiresAt: "2027-01-02",
    })
    app.setExpirySmsSenderForTests(async () => ({
      success: true,
      provider: "aligo",
      dryRun: true,
      messageId: "mock",
      errorCode: null,
      errorMessage: null,
      requestSummary: {},
      responseSummary: {},
    }))
    const first = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(first.sent).toBe(1)
    app.updateMember(member.id, { expires_at: "2027-02-02" })
    const second = await app.dispatchDueMemberExpirySms(
      kstDate("2027-01-30T01:00:00.000Z"),
    )
    expect(second.sent).toBe(1)
  })

  it("blocks duplicate sends for the same member, expiry, and rule", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    createTestMember(app, { name: "중복", expiresAt: "2027-01-02" })
    let calls = 0
    app.setExpirySmsSenderForTests(async () => {
      calls += 1
      return {
        success: true,
        provider: "aligo",
        dryRun: true,
        messageId: "mock",
        errorCode: null,
        errorMessage: null,
        requestSummary: {},
        responseSummary: {},
      }
    })
    await app.dispatchDueMemberExpirySms(kstDate("2026-12-30T01:00:00.000Z"))
    await app.dispatchDueMemberExpirySms(kstDate("2026-12-30T01:05:00.000Z"))
    expect(calls).toBe(1)
  })

  it("does not resend after a simulated server restart", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    createTestMember(app, { name: "재시작", expiresAt: "2027-01-02" })
    app.setExpirySmsSenderForTests(async () => ({
      success: true,
      provider: "aligo",
      dryRun: true,
      messageId: "mock",
      errorCode: null,
      errorMessage: null,
      requestSummary: {},
      responseSummary: {},
    }))
    await app.dispatchDueMemberExpirySms(kstDate("2026-12-30T01:00:00.000Z"))
    app.sqlite.closeDbForTests()
    const restarted = await import("@/lib/member-expiry-sms/dispatcher")
    const sender = await import("@/lib/member-expiry-sms/sender")
    let calls = 0
    sender.setExpirySmsSenderForTests(async () => {
      calls += 1
      return {
        success: true,
        provider: "aligo",
        dryRun: true,
        messageId: "mock",
        errorCode: null,
        errorMessage: null,
        requestSummary: {},
        responseSummary: {},
      }
    })
    const result = await restarted.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T02:00:00.000Z"),
    )
    expect(result.sent).toBe(0)
    expect(calls).toBe(0)
  })

  it("blocks concurrent scheduler runs from double sending", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    createTestMember(app, { name: "동시", expiresAt: "2027-01-02" })
    let calls = 0
    app.setExpirySmsSenderForTests(async () => {
      calls += 1
      await new Promise((resolve) => setTimeout(resolve, 40))
      return {
        success: true,
        provider: "aligo",
        dryRun: true,
        messageId: "mock",
        errorCode: null,
        errorMessage: null,
        requestSummary: {},
        responseSummary: {},
      }
    })
    const now = kstDate("2026-12-30T01:00:00.000Z")
    await Promise.all([
      app.dispatchDueMemberExpirySms(now),
      app.dispatchDueMemberExpirySms(now),
    ])
    expect(calls).toBe(1)
  })

  it("does not send when the feature is OFF", async () => {
    const app = await loadApp()
    fillRequiredSettings(app, false)
    createTestMember(app, { name: "오프", expiresAt: "2027-01-02" })
    app.setExpirySmsSenderForTests(async () => {
      throw new Error("should not send")
    })
    const result = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(result.sent).toBe(0)
  })

  it("does not blast already expired members on first activation", async () => {
    const app = await loadApp()
    fillRequiredSettings(app, true)
    createTestMember(app, { name: "과거만료", expiresAt: "2026-11-01" })
    app.setExpirySmsSenderForTests(async () => {
      throw new Error("should not send")
    })
    const result = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(result.sent).toBe(0)
  })

  it("records failures, missing template values, and unknown timeouts", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    app.updateMemberExpirySmsSettings({ account_number: "" })
    createTestMember(app, { name: "계좌없음", expiresAt: "2027-01-02" })
    app.setExpirySmsSenderForTests(async () => {
      throw new Error("should not send")
    })
    const missing = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:00:00.000Z"),
    )
    expect(missing.failed).toBe(1)
    expect(app.listMemberExpirySmsLogs({ status: "failed" })[0]?.error_code).toBe(
      "missing_template_value",
    )

    fillRequiredSettings(app)
    createTestMember(app, {
      name: "잔액부족",
      phone: "01022223333",
      expiresAt: "2027-01-02",
    })
    app.setExpirySmsSenderForTests(async () => ({
      success: false,
      provider: "aligo",
      dryRun: false,
      messageId: null,
      errorCode: "insufficient_balance",
      errorMessage: "전송가능 건수 부족(충전잔액부족)",
      requestSummary: {},
      responseSummary: {},
    }))
    const failed = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:10:00.000Z"),
    )
    expect(failed.failed).toBeGreaterThanOrEqual(1)

    createTestMember(app, {
      name: "타임아웃",
      phone: "01033334444",
      expiresAt: "2027-01-02",
    })
    app.setExpirySmsSenderForTests(async (input) => {
      if (input.to === "01033334444") {
        return {
          success: false,
          provider: "aligo",
          dryRun: false,
          messageId: null,
          errorCode: "network_error",
          errorMessage: "알리고 네트워크 오류가 발생했습니다.",
          requestSummary: {},
          responseSummary: {},
        }
      }
      return {
        success: true,
        provider: "aligo",
        dryRun: true,
        messageId: "mock",
        errorCode: null,
        errorMessage: null,
        requestSummary: {},
        responseSummary: {},
      }
    })
    const unknown = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:20:00.000Z"),
    )
    expect(unknown.unknown).toBe(1)
    const again = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T01:30:00.000Z"),
    )
    expect(again.sent).toBe(0)
  })

  it("classifies SMS/LMS by EUC-KR bytes and keeps existing template helpers", async () => {
    const app = await loadApp()
    const rendered = app.renderExpirySmsTemplate("{이름}", { 이름: "홍길동" })
    expect(rendered.ok).toBe(true)
    if (rendered.ok) {
      expect(rendered.messageType).toBe("SMS")
    }
    const long = app.renderExpirySmsTemplate("{이름}", {
      이름: "가".repeat(50),
    })
    expect(long.ok).toBe(true)
    if (long.ok) expect(long.messageType).toBe("LMS")
  })

  it("blocks automatic send outside the quiet-hours window", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    createTestMember(app, { name: "야간차단", expiresAt: "2027-01-02" })
    app.setExpirySmsSenderForTests(async () => {
      throw new Error("should not send")
    })
    const result = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T12:00:00.000Z"),
    )
    expect(result.sent).toBe(0)
  })

  it("does not send immediately when turned ON at 21:00 KST", async () => {
    const app = await loadApp()
    fillRequiredSettings(app, false)
    createTestMember(app, { name: "늦은켜기", expiresAt: "2027-01-02" })
    app.updateMemberExpirySmsSettings({ enabled: true })
    app.setExpirySmsSenderForTests(async () => {
      throw new Error("should not send")
    })
    const result = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T12:00:00.000Z"),
    )
    expect(result.sent).toBe(0)
  })

  it("carries over to the next window start with recomputed remaining days", async () => {
    const app = await loadApp()
    fillRequiredSettings(app, false)
    createTestMember(app, { name: "이월회원", expiresAt: "2027-01-02" })
    const bodies: string[] = []
    app.setExpirySmsSenderForTests(async (input) => {
      bodies.push(input.message)
      return {
        success: true,
        provider: "aligo",
        dryRun: true,
        messageId: "mock",
        errorCode: null,
        errorMessage: null,
        requestSummary: {},
        responseSummary: {},
      }
    })
    await app.dispatchDueMemberExpirySms(kstDate("2026-12-30T12:00:00.000Z"))
    app.updateMemberExpirySmsSettings({ enabled: true })
    const carried = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-31T00:00:00.000Z"),
    )
    expect(carried.sent).toBe(1)
    expect(bodies[0]).toContain("2일 후")
    expect(bodies[0]).not.toContain("3일 후")
  })

  it("skips carry-over when expiry changed, inactive, opted out, or wording is stale", async () => {
    const app = await loadApp()
    fillRequiredSettings(app, false)
    const changed = createTestMember(app, {
      name: "만기변경",
      phone: "01011110001",
      expiresAt: "2027-01-02",
    })
    const inactive = createTestMember(app, {
      name: "비활성이월",
      phone: "01011110002",
      expiresAt: "2027-01-02",
    })
    const opted = createTestMember(app, {
      name: "수신제외이월",
      phone: "01011110003",
      expiresAt: "2027-01-02",
    })
    app.setExpirySmsSenderForTests(async () => {
      throw new Error("should not send")
    })
    await app.dispatchDueMemberExpirySms(kstDate("2026-12-30T12:00:00.000Z"))
    app.updateMember(changed.id, { expires_at: "2027-02-01" })
    app.updateMember(inactive.id, { is_active: false })
    app.updateMember(opted.id, { expiry_sms_opt_out: true })
    app.updateMemberExpirySmsSettings({ enabled: true })
    const skipped = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-31T00:00:00.000Z"),
    )
    expect(skipped.sent).toBe(0)

    const rule = app.listMemberExpirySmsRules()[0]!
    app.updateMemberExpirySmsRule(rule.id, {
      message_template: "{이름} 3일 후 만료 {만기일} {연장금액} {은행명} {계좌번호} {예금주}",
    })
    createTestMember(app, {
      name: "고정문구",
      phone: "01011110004",
      expiresAt: "2027-01-02",
    })
    const stale = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-31T00:05:00.000Z"),
    )
    expect(stale.sent).toBe(0)
    expect(
      app
        .listMemberExpirySmsLogs({ status: "excluded" })
        .some((row) => row.exclusion_reason === "carry_over_blocked"),
    ).toBe(true)
  })

  it("does not send twice across carry-over", async () => {
    const app = await loadApp()
    fillRequiredSettings(app, false)
    createTestMember(app, { name: "이월중복", expiresAt: "2027-01-02" })
    let calls = 0
    app.setExpirySmsSenderForTests(async () => {
      calls += 1
      return {
        success: true,
        provider: "aligo",
        dryRun: true,
        messageId: "mock",
        errorCode: null,
        errorMessage: null,
        requestSummary: {},
        responseSummary: {},
      }
    })
    app.updateMemberExpirySmsSettings({ enabled: true })
    await app.dispatchDueMemberExpirySms(kstDate("2026-12-31T00:00:00.000Z"))
    await app.dispatchDueMemberExpirySms(kstDate("2026-12-31T01:00:00.000Z"))
    expect(calls).toBe(1)
  })

  it("applies a changed send window immediately", async () => {
    const app = await loadApp()
    fillRequiredSettings(app)
    createTestMember(app, { name: "창변경", expiresAt: "2027-01-02" })
    app.updateMemberExpirySmsSettings({
      send_window_start_hour: 9,
      send_window_start_minute: 0,
      send_window_end_hour: 11,
      send_window_end_minute: 0,
    })
    app.setExpirySmsSenderForTests(async () => ({
      success: true,
      provider: "aligo",
      dryRun: true,
      messageId: "mock",
      errorCode: null,
      errorMessage: null,
      requestSummary: {},
      responseSummary: {},
    }))
    const blocked = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T03:00:00.000Z"),
    )
    expect(blocked.sent).toBe(0)
    app.updateMemberExpirySmsSettings({
      send_window_end_hour: 20,
      send_window_end_minute: 0,
    })
    const allowed = await app.dispatchDueMemberExpirySms(
      kstDate("2026-12-30T03:00:00.000Z"),
    )
    expect(allowed.sent).toBe(1)
  })
})
