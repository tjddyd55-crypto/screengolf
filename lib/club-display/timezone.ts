export const DISPLAY_TIME_ZONE = "Asia/Seoul"

type DateInput = Date | string | number

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value)
}

function part(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string {
  return parts.find((item) => item.type === type)?.value ?? ""
}

function kstParts(value: DateInput) {
  const date = toDate(value)
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DISPLAY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)

  return {
    year: part(parts, "year"),
    month: part(parts, "month"),
    day: part(parts, "day"),
    hour: part(parts, "hour"),
    minute: part(parts, "minute"),
    second: part(parts, "second"),
  }
}

/** A에 보내는 현재 월. 서버/브라우저 TZ와 무관하게 KST 기준이다. */
export function getKstYearMonth(value: DateInput = new Date()): string {
  const parts = kstParts(value)
  return `${parts.year}-${parts.month}`
}

export function formatKstMonthLabel(month: string | null | undefined): string {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return ""
  const [year, mon] = month.split("-")
  return `${year}년 ${Number(mon)}월`
}

export function formatKstClock(value: DateInput): string {
  const parts = kstParts(value)
  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

export function formatKstDateTime(value: DateInput): string {
  return formatKstClock(value)
}

/** SQLite datetime('now')처럼 타임존이 없는 값은 UTC로 해석한다. */
export function parseStoredTime(value: string): Date {
  if (/Z$|[+-]\d{2}:\d{2}$/.test(value) || value.includes("T")) {
    return new Date(value)
  }
  return new Date(`${value.replace(" ", "T")}Z`)
}

export function formatStoredKst(value: string | null | undefined): string {
  if (!value) return "-"
  const date = parseStoredTime(value)
  if (Number.isNaN(date.getTime())) return "-"
  return formatKstClock(date)
}

export function kstNowIso(value: DateInput = new Date()): string {
  const parts = kstParts(value)
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+09:00`
}
