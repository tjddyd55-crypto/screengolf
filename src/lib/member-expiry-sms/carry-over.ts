import type { OffsetKind } from "@/lib/member-expiry-sms/constants"
import { diffIsoDates, parseIsoDate } from "@/lib/member-expiry-sms/kst"

export type CarryOverAccuracyInput = {
  offsetKind: OffsetKind
  offsetDays: number
  expiryDate: string
  today: string
  template: string
}

function remainingDays(expiryDate: string, today: string): number {
  return diffIsoDates(expiryDate, today)
}

function templateUsesRemainingDays(template: string): boolean {
  return template.includes("{남은일수}")
}

function templateHasFixedDayCount(template: string, days: number): boolean {
  return template.includes(`${days}일`)
}

/**
 * 이월 발송 직전에 문구가 아직 맞는지 본다.
 * {남은일수}가 있으면 재계산 값으로 맞출 수 있다.
 * 규칙에 묶인 고정 일수 문구이거나, 만기 전/당일 전제가 깨지면 이월하지 않는다.
 */
export function isCarryOverMessageAccurate(
  input: CarryOverAccuracyInput,
): boolean {
  const expiry = parseIsoDate(input.expiryDate)
  const today = parseIsoDate(input.today)
  if (!expiry || !today) return false

  const remaining = remainingDays(expiry, today)

  if (input.offsetKind === "before") {
    if (today >= expiry) return false
    if (templateUsesRemainingDays(input.template)) return remaining >= 1
    if (templateHasFixedDayCount(input.template, input.offsetDays)) {
      return remaining === input.offsetDays
    }
    return remaining >= 1
  }

  if (input.offsetKind === "on") {
    return today === expiry
  }

  if (today <= expiry) return false
  const daysAfter = remainingDays(today, expiry)
  if (templateUsesRemainingDays(input.template)) return true
  if (templateHasFixedDayCount(input.template, input.offsetDays)) {
    return daysAfter === input.offsetDays
  }
  return true
}

export function carryOverBlockReason(input: CarryOverAccuracyInput): string {
  if (input.offsetKind === "before" && input.today >= input.expiryDate) {
    return "만기 전 규칙인데 이월 시점에 이미 만기일이 지났거나 당일이라 문구가 맞지 않습니다."
  }
  if (input.offsetKind === "on" && input.today !== input.expiryDate) {
    return "만기 당일 규칙인데 이월 시점이 당일이 아니라 문구가 맞지 않습니다."
  }
  if (input.offsetKind === "after" && input.today <= input.expiryDate) {
    return "만기 후 규칙인데 이월 시점이 만기 이후가 아니라 문구가 맞지 않습니다."
  }
  return "이월 후 남은 일수와 규칙 문구가 맞지 않아 발송하지 않습니다."
}
