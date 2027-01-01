import {
  MAX_CATCH_UP_GRACE_MINUTES,
  MAX_OFFSET_DAYS,
  OFFSET_KINDS,
  type OffsetKind,
} from "@/lib/member-expiry-sms/constants"
import { findUnknownTemplateTokens } from "@/lib/member-expiry-sms/template"

export function parseOffsetKind(value: unknown): OffsetKind {
  if (typeof value === "string" && (OFFSET_KINDS as readonly string[]).includes(value)) {
    return value as OffsetKind
  }
  throw new Error("발송 기준이 올바르지 않습니다.")
}

export function parseHour(value: unknown): number {
  const hour = Number(value)
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error("발송 시간이 올바르지 않습니다.")
  }
  return hour
}

export function parseMinute(value: unknown): number {
  const minute = Number(value)
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new Error("발송 분이 올바르지 않습니다.")
  }
  return minute
}

export function parseOffsetDays(kind: OffsetKind, value: unknown): number {
  if (kind === "on") return 0
  const days = Number(value)
  if (!Number.isInteger(days) || days < 1 || days > MAX_OFFSET_DAYS) {
    throw new Error("만기 기준 일수는 1~60 사이여야 합니다.")
  }
  return days
}

export function parseGraceMinutes(value: unknown): number {
  const minutes = Number(value)
  if (
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > MAX_CATCH_UP_GRACE_MINUTES
  ) {
    throw new Error("따라잡기 허용 시간이 올바르지 않습니다.")
  }
  return minutes
}

export function parseSendWindow(input: {
  startHour: unknown
  startMinute: unknown
  endHour: unknown
  endMinute: unknown
}): {
  send_window_start_hour: number
  send_window_start_minute: number
  send_window_end_hour: number
  send_window_end_minute: number
} {
  const window = {
    send_window_start_hour: parseHour(input.startHour),
    send_window_start_minute: parseMinute(input.startMinute),
    send_window_end_hour: parseHour(input.endHour),
    send_window_end_minute: parseMinute(input.endMinute),
  }
  const start =
    window.send_window_start_hour * 60 + window.send_window_start_minute
  const end = window.send_window_end_hour * 60 + window.send_window_end_minute
  if (start >= end) {
    throw new Error("자동문자 발송 허용 시간의 시작은 종료보다 빨라야 합니다.")
  }
  return window
}

export function assertRuleTimeInsideWindow(
  sendHour: number,
  sendMinute: number,
  window: {
    send_window_start_hour: number
    send_window_start_minute: number
    send_window_end_hour: number
    send_window_end_minute: number
  },
): void {
  const sendAt = sendHour * 60 + sendMinute
  const start = window.send_window_start_hour * 60 + window.send_window_start_minute
  const end = window.send_window_end_hour * 60 + window.send_window_end_minute
  if (sendAt < start || sendAt > end) {
    throw new Error(
      "규칙 발송 시간은 자동문자 발송 허용 시간 안에 있어야 합니다.",
    )
  }
}

export function parseOptionalPrice(value: unknown): number | null {
  if (value == null || value === "") return null
  const price = Number(value)
  if (!Number.isInteger(price) || price < 0) {
    throw new Error("단가는 0 이상의 정수여야 합니다.")
  }
  return price
}

export function assertTemplateTokens(template: string): void {
  const unknown = findUnknownTemplateTokens(template)
  if (unknown.length > 0) {
    throw new Error(`지원하지 않는 치환 변수: ${unknown.join(", ")}`)
  }
  if (!template.trim()) {
    throw new Error("문자 내용을 입력해 주세요.")
  }
}
