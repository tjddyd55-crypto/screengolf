const TIME_ZONE = "Asia/Seoul";

type Parts = { year: string; month: string; day: string; hour: string; weekday: string };

function readParts(date: Date): Parts {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: string) => formatted.find((part) => part.type === type)?.value ?? "";
  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour: pick("hour"),
    weekday: pick("weekday"),
  };
}

export function kstDateString(date = new Date()): string {
  const parts = readParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function kstHour(date = new Date()): number {
  const hour = Number(readParts(date).hour);
  return hour === 24 ? 0 : hour;
}

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function kstDow(date = new Date()): number {
  return WEEKDAY_INDEX[readParts(date).weekday] ?? 0;
}

export function kstMonthKey(date = new Date()): string {
  return kstDateString(date).slice(0, 7);
}

export function atKst(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - 9 * 60 * 60 * 1000);
}

const KST_OFFSET = /(?:[zZ]|[+-]\d{2}:\d{2})$/;
const KST_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const KST_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

function inRange(year: number, month: number, day: number, hour = 0, minute = 0): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return false;
  const probe = atKst(year, month, day, hour, minute);
  return kstDateString(probe) === `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** 폼의 날짜·시각은 시간대가 없으면 한국 시간으로 읽는다. */
export function parseKstInput(value: string): Date | null {
  const text = value.trim();
  if (!text) return null;
  if (KST_OFFSET.test(text)) {
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const dateOnly = KST_DATE.exec(text);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    if (!inRange(year, month, day)) return null;
    return atKst(year, month, day);
  }
  const dateTime = KST_DATE_TIME.exec(text);
  if (!dateTime) return null;
  const year = Number(dateTime[1]);
  const month = Number(dateTime[2]);
  const day = Number(dateTime[3]);
  const hour = Number(dateTime[4]);
  const minute = Number(dateTime[5]);
  if (!inRange(year, month, day, hour, minute)) return null;
  return atKst(year, month, day, hour, minute);
}

export function kstDayRange(kstDate: string): { start: Date; end: Date } {
  const [year, month, day] = kstDate.split("-").map(Number);
  const start = atKst(year, month, day, 0, 0);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function shiftKstMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function kstMonthRange(year: number, month: number): { start: Date; end: Date } {
  const next = shiftKstMonth(year, month, 1);
  return { start: atKst(year, month, 1), end: atKst(next.year, next.month, 1) };
}

export type StatsPreset = "today" | "7d" | "month" | "lastMonth" | "custom";

export function resolveStatsRange(input: {
  preset: StatsPreset;
  from?: string;
  to?: string;
  now?: Date;
}): { start: Date; end: Date; label: string } {
  const now = input.now ?? new Date();
  const today = kstDateString(now);
  if (input.preset === "today") {
    const range = kstDayRange(today);
    return { ...range, label: "오늘" };
  }
  if (input.preset === "7d") {
    const [year, month, day] = today.split("-").map(Number);
    const start = new Date(atKst(year, month, day).getTime() - 6 * 24 * 60 * 60 * 1000);
    const end = new Date(atKst(year, month, day).getTime() + 24 * 60 * 60 * 1000);
    return { start, end, label: "최근 7일" };
  }
  if (input.preset === "lastMonth") {
    const [year, month] = kstMonthKey(now).split("-").map(Number);
    const prev = shiftKstMonth(year, month, -1);
    return { ...kstMonthRange(prev.year, prev.month), label: "지난달" };
  }
  if (input.preset === "custom" && input.from && input.to) {
    const start = kstDayRange(input.from).start;
    const end = kstDayRange(input.to).end;
    return { start, end, label: `${input.from} ~ ${input.to}` };
  }
  const [year, month] = kstMonthKey(now).split("-").map(Number);
  return { ...kstMonthRange(year, month), label: "이번 달" };
}

export function formatKstDateTime(date: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function formatKstDate(date: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

export function isWeekdayEvening(dow: number, hour: number): boolean {
  return dow >= 1 && dow <= 5 && hour >= 18 && hour < 23;
}

export function isWeekend(dow: number): boolean {
  return dow === 0 || dow === 6;
}
