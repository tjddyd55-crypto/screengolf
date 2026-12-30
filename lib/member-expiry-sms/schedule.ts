import type { OffsetKind } from "@/lib/member-expiry-sms/constants"
import {
  addDaysToIsoDate,
  getKstDateTime,
  parseIsoDate,
  toMinutesOfDay,
  type KstDateTime,
} from "@/lib/member-expiry-sms/kst"

export type RuleSchedule = {
  offsetKind: OffsetKind
  offsetDays: number
  sendHour: number
  sendMinute: number
}

export function resolveSendDate(
  expiryDate: string,
  rule: Pick<RuleSchedule, "offsetKind" | "offsetDays">,
): string | null {
  const expiry = parseIsoDate(expiryDate)
  if (!expiry) return null
  if (rule.offsetKind === "on") return expiry
  if (rule.offsetKind === "before") {
    return addDaysToIsoDate(expiry, -Math.abs(rule.offsetDays))
  }
  return addDaysToIsoDate(expiry, Math.abs(rule.offsetDays))
}

export function isAfterExpiryRule(rule: Pick<RuleSchedule, "offsetKind">): boolean {
  return rule.offsetKind === "after"
}

export function isWithinSendWindow(input: {
  now?: Date
  sendDate: string
  sendHour: number
  sendMinute: number
  catchUpGraceMinutes: number
}): boolean {
  const kst = getKstDateTime(input.now)
  if (kst.date !== input.sendDate) return false

  const sendAt = toMinutesOfDay(input.sendHour, input.sendMinute)
  if (kst.minutesOfDay < sendAt) return false

  if (input.catchUpGraceMinutes <= 0) {
    return true
  }

  return kst.minutesOfDay <= sendAt + input.catchUpGraceMinutes
}

export type DispatchKind = "same_day" | "carry_over"

export function resolveDispatchKind(input: {
  now?: Date
  sendDate: string
  sendHour: number
  sendMinute: number
  catchUpGraceMinutes: number
  withinQuietHours: boolean
}): DispatchKind | null {
  if (!input.withinQuietHours) return null
  if (
    isWithinSendWindow({
      now: input.now,
      sendDate: input.sendDate,
      sendHour: input.sendHour,
      sendMinute: input.sendMinute,
      catchUpGraceMinutes: input.catchUpGraceMinutes,
    })
  ) {
    return "same_day"
  }

  const today = getKstDateTime(input.now).date
  if (today === addDaysToIsoDate(input.sendDate, 1)) {
    return "carry_over"
  }
  return null
}

export function describeWindowState(input: {
  now?: Date
  sendDate: string
  sendHour: number
  sendMinute: number
  catchUpGraceMinutes: number
}): "before" | "open" | "closed" | "other_day" {
  const kst = getKstDateTime(input.now)
  if (kst.date !== input.sendDate) return "other_day"
  const sendAt = toMinutesOfDay(input.sendHour, input.sendMinute)
  if (kst.minutesOfDay < sendAt) return "before"
  if (isWithinSendWindow(input)) return "open"
  return "closed"
}

export function scheduledAtLabel(
  sendDate: string,
  hour: number,
  minute: number,
): string {
  return `${sendDate} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
}

export function currentKst(now?: Date): KstDateTime {
  return getKstDateTime(now)
}
