import { describe, expect, it } from "vitest"
import { addDaysToIsoDate, diffIsoDates, getKstDateTime } from "@/lib/member-expiry-sms/kst"
import { resolveSendDate, isWithinSendWindow } from "@/lib/member-expiry-sms/schedule"
import {
  insertVariableAtCursor,
  renderExpirySmsTemplate,
} from "@/lib/member-expiry-sms/template"
import { classifyStoreSmsSendResult } from "@/lib/member-expiry-sms/send-outcome"

describe("expiry sms kst and template", () => {
  it("computes KST calendar dates independently of UTC", () => {
    const kst = getKstDateTime(new Date("2026-12-30T01:00:00.000Z"))
    expect(kst.date).toBe("2026-12-30")
    expect(kst.hour).toBe(10)
    expect(addDaysToIsoDate("2026-12-30", 3)).toBe("2027-01-02")
    expect(diffIsoDates("2027-01-02", "2026-12-30")).toBe(3)
  })

  it("resolves before/on/after send dates", () => {
    expect(
      resolveSendDate("2027-01-02", { offsetKind: "before", offsetDays: 3 }),
    ).toBe("2026-12-30")
    expect(
      resolveSendDate("2026-12-30", { offsetKind: "on", offsetDays: 0 }),
    ).toBe("2026-12-30")
    expect(
      resolveSendDate("2026-12-29", { offsetKind: "after", offsetDays: 1 }),
    ).toBe("2026-12-30")
  })

  it("allows same-day catch-up and rejects the next day", () => {
    expect(
      isWithinSendWindow({
        now: new Date("2026-12-30T05:00:00.000Z"),
        sendDate: "2026-12-30",
        sendHour: 10,
        sendMinute: 0,
        catchUpGraceMinutes: 0,
      }),
    ).toBe(true)
    expect(
      isWithinSendWindow({
        now: new Date("2026-12-31T01:00:00.000Z"),
        sendDate: "2026-12-30",
        sendHour: 10,
        sendMinute: 0,
        catchUpGraceMinutes: 0,
      }),
    ).toBe(false)
  })

  it("refuses incomplete substitution and inserts variables at the cursor", () => {
    const missing = renderExpirySmsTemplate("{이름} {계좌번호}", { 이름: "홍길동" })
    expect(missing.ok).toBe(false)
    const inserted = insertVariableAtCursor("안녕 ", "이름", 3, 3)
    expect(inserted.next).toBe("안녕 {이름}")
  })

  it("marks network failures as unknown", () => {
    const outcome = classifyStoreSmsSendResult({
      success: false,
      provider: "aligo",
      dryRun: false,
      messageId: null,
      errorCode: "network_error",
      errorMessage: "알리고 네트워크 오류가 발생했습니다.",
      requestSummary: {},
      responseSummary: null,
    })
    expect(outcome.status).toBe("unknown")
  })
})
