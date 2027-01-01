import { getKoreaYearMonth, getPreviousMonth } from "./date-range"
import type { RankedPlayer } from "./ranking-generator"

export type Feed = "current-month" | "last-month"
export type BoardStatus = "ready" | "empty" | "waiting" | "delayed"
export type Board = {
  year: number
  month: number
  data: RankedPlayer[]
  finalized: boolean
  stale: boolean
  status: BoardStatus
  updatedAt: string | null
}

function isPlayer(value: unknown): value is RankedPlayer {
  const player = value as RankedPlayer
  return Number.isInteger(player?.rank) &&
    typeof player.nickname === "string" &&
    Number.isFinite(player.handicap)
}

export function periodFor(feed: Feed, date = new Date()) {
  const current = getKoreaYearMonth(date)
  return feed === "current-month" ? current : getPreviousMonth(current.year, current.month)
}

export function readBoard(feed: Feed, raw: unknown, date = new Date()): Board | null {
  const value = raw as Partial<Board> & { success?: boolean; updatedAt?: string | null }
  const period = periodFor(feed, date)
  if (value?.success !== true || value.year !== period.year || value.month !== period.month ||
      !Array.isArray(value.data) || !value.data.every(isPlayer)) {
    return null
  }
  const data = value.data.slice(0, feed === "last-month" ? 5 : 100)
    .map(({ rank, nickname, handicap }) => ({ rank, nickname, handicap }))
  const stale = Boolean(value.stale)
  const status = resolveStatus(feed, data.length, stale, value.status)
  return {
    ...period,
    data,
    finalized: value.finalized === true,
    stale,
    status,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : null,
  }
}

function resolveStatus(
  feed: Feed,
  count: number,
  stale: boolean,
  rawStatus: unknown,
): BoardStatus {
  if (rawStatus === "ready" || rawStatus === "empty" || rawStatus === "waiting" || rawStatus === "delayed") {
    return rawStatus
  }
  if (stale) return "delayed"
  if (count > 0) return "ready"
  return feed === "current-month" ? "empty" : "waiting"
}

export function keepSameMonth(previous: Board | null, feed: Feed, date = new Date()) {
  const period = periodFor(feed, date)
  if (!previous || previous.year !== period.year || previous.month !== period.month) return null
  return { ...previous, stale: true, status: previous.data.length ? "delayed" : previous.status }
}

export function currentMonthEmptyMessage(board: Board | null): string {
  if (!board || board.status === "waiting") return "이번 달 순위 집계 대기 중 · 자동 갱신"
  if (board.status === "delayed") return "순위 갱신이 지연되고 있습니다."
  if (board.status === "empty" || board.data.length === 0) {
    return "이번 달 첫 순위를 기다리고 있습니다."
  }
  return "이번 달 순위 집계 대기 중 · 자동 갱신"
}
