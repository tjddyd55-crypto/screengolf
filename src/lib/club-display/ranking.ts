import type { ClubRankingRow } from "./types"

export const CLUB_RANKING_PAGE_SIZE = 6
export const CLUB_RANKING_PAGE_MS = 8000

export const DEFAULT_TIE_RULE =
  "체크인 횟수 내림차순, 동률이면 달성률, 그다음 동호회명 가나다순"

export function sortClubRanking(rows: ClubRankingRow[]): ClubRankingRow[] {
  const sorted = [...rows].sort((a, b) => {
    if (b.checkins !== a.checkins) return b.checkins - a.checkins
    if (b.rate !== a.rate) return b.rate - a.rate
    return a.name.localeCompare(b.name, "ko")
  })

  return sorted.map((row, index) => ({
    ...row,
    rank: index + 1,
  }))
}

export function paginateClubRanking(
  rows: ClubRankingRow[],
  pageIndex: number,
  pageSize = CLUB_RANKING_PAGE_SIZE,
): { page: ClubRankingRow[]; pageCount: number; pageIndex: number } {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const safeIndex = ((pageIndex % pageCount) + pageCount) % pageCount
  const start = safeIndex * pageSize
  return {
    page: rows.slice(start, start + pageSize),
    pageCount,
    pageIndex: safeIndex,
  }
}

const ACHIEVED_PREFIX = /^달성\s*[·:]?\s*/

export function stripAchievedPrefix(value: string): string {
  return value.replace(ACHIEVED_PREFIX, "").trim()
}

export function formatClubRankingStatus(club: {
  badge: string | null
  nextReward: string | null
  achievedRewards: string[]
}): string {
  const achieved = club.achievedRewards
    .map((item) => stripAchievedPrefix(item))
    .find((item) => item.length > 0)
  if (achieved) return `달성 · ${achieved}`

  if (club.nextReward) {
    const next = stripAchievedPrefix(club.nextReward)
    if (club.badge === "달성 임박") return `달성 임박 · 다음 상품 ${next}`
    return `다음 상품 · ${next}`
  }

  if (club.badge) return club.badge
  return ""
}

export function isStaleTimestamp(
  lastSuccessAt: string | null,
  nowMs: number,
  staleAfterMs: number,
): boolean {
  if (!lastSuccessAt) return true
  const parsed = Date.parse(lastSuccessAt)
  if (Number.isNaN(parsed)) return true
  return nowMs - parsed > staleAfterMs
}
