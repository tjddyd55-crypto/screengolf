import { MEMBER_EXPIRY_SMS_TIMEZONE } from "@/lib/member-expiry-sms/constants"

export type KstDateTime = {
  date: string
  hour: number
  minute: number
  second: number
  minutesOfDay: number
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

export function parseIsoDate(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim().slice(0, 10)
  if (!DATE_PATTERN.test(trimmed)) return null
  return trimmed
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parsed = parseIsoDate(isoDate)
  if (!parsed) {
    throw new Error("invalid_iso_date")
  }
  const [year, month, day] = parsed.split("-").map(Number)
  const utc = Date.UTC(year, month - 1, day + days)
  const next = new Date(utc)
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`
}

export function diffIsoDates(later: string, earlier: string): number {
  const laterParsed = parseIsoDate(later)
  const earlierParsed = parseIsoDate(earlier)
  if (!laterParsed || !earlierParsed) {
    throw new Error("invalid_iso_date")
  }
  const [ly, lm, ld] = laterParsed.split("-").map(Number)
  const [ey, em, ed] = earlierParsed.split("-").map(Number)
  const laterUtc = Date.UTC(ly, lm - 1, ld)
  const earlierUtc = Date.UTC(ey, em - 1, ed)
  return Math.round((laterUtc - earlierUtc) / 86_400_000)
}

export function getKstDateTime(now: Date = new Date()): KstDateTime {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MEMBER_EXPIRY_SMS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "00"

  const hour = Number(read("hour"))
  const minute = Number(read("minute"))
  return {
    date: `${read("year")}-${read("month")}-${read("day")}`,
    hour,
    minute,
    second: Number(read("second")),
    minutesOfDay: hour * 60 + minute,
  }
}

export function formatKstDateTimeLabel(now: Date = new Date()): string {
  const kst = getKstDateTime(now)
  return `${kst.date} ${pad2(kst.hour)}:${pad2(kst.minute)}`
}

export function formatSendTimeLabel(hour: number, minute: number): string {
  const period = hour < 12 ? "오전" : "오후"
  const hour12 = hour % 12 === 0 ? 12 : hour % 12
  return `${period} ${hour12}:${pad2(minute)}`
}

export function toMinutesOfDay(hour: number, minute: number): number {
  return hour * 60 + minute
}
