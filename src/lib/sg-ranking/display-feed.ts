import { getKoreaYearMonth, getPreviousMonth } from "./date-range"
import type { RankedPlayer } from "./ranking-generator"

export type Feed = "current-month" | "last-month"
export type Board = {
  year: number
  month: number
  data: RankedPlayer[]
  finalized: boolean
  stale: boolean
}

export function periodFor(feed: Feed, date = new Date()) {
  const current = getKoreaYearMonth(date)
  return feed === "current-month" ? current : getPreviousMonth(current.year, current.month)
}

export function readBoard(feed: Feed, raw: unknown, date = new Date()): Board | null {
  const value = raw as Partial<Board> & { success?: boolean }
  const period = periodFor(feed, date)
  if (value?.success !== true || value.year !== period.year || value.month !== period.month ||
      !Array.isArray(value.data) || !value.data.length ||
      !value.data.every(p => Number.isInteger(p?.rank) && typeof p.nickname === "string" && Number.isFinite(p.handicap))) {
    return null
  }
  const data = value.data.slice(0, feed === "last-month" ? 5 : 100)
    .map(({ rank, nickname, handicap }) => ({ rank, nickname, handicap }))
  return { ...period, data, finalized: value.finalized === true, stale: Boolean(value.stale) }
}

export function keepSameMonth(previous: Board | null, feed: Feed, date = new Date()) {
  const period = periodFor(feed, date)
  if (!previous || previous.year !== period.year || previous.month !== period.month) return null
  return { ...previous, stale: true }
}
