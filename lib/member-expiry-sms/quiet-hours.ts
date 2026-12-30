import type { MemberExpirySmsSettings } from "@/lib/db/member-expiry-sms"
import { getKstDateTime, toMinutesOfDay } from "@/lib/member-expiry-sms/kst"

export type SendWindow = {
  startHour: number
  startMinute: number
  endHour: number
  endMinute: number
}

export function sendWindowFromSettings(
  settings: Pick<
    MemberExpirySmsSettings,
    | "send_window_start_hour"
    | "send_window_start_minute"
    | "send_window_end_hour"
    | "send_window_end_minute"
  >,
): SendWindow {
  return {
    startHour: settings.send_window_start_hour,
    startMinute: settings.send_window_start_minute,
    endHour: settings.send_window_end_hour,
    endMinute: settings.send_window_end_minute,
  }
}

export function windowStartMinutes(window: SendWindow): number {
  return toMinutesOfDay(window.startHour, window.startMinute)
}

export function windowEndMinutes(window: SendWindow): number {
  return toMinutesOfDay(window.endHour, window.endMinute)
}

export function isValidSendWindow(window: SendWindow): boolean {
  return windowStartMinutes(window) < windowEndMinutes(window)
}

export function isWithinQuietHoursWindow(
  now: Date,
  window: SendWindow,
): boolean {
  const minutes = getKstDateTime(now).minutesOfDay
  return minutes >= windowStartMinutes(window) && minutes <= windowEndMinutes(window)
}

export function isRuleTimeInsideWindow(
  sendHour: number,
  sendMinute: number,
  window: SendWindow,
): boolean {
  const minutes = toMinutesOfDay(sendHour, sendMinute)
  return minutes >= windowStartMinutes(window) && minutes <= windowEndMinutes(window)
}

export function formatSendWindowLabel(window: SendWindow): string {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${pad(window.startHour)}:${pad(window.startMinute)}–${pad(window.endHour)}:${pad(window.endMinute)}`
}
