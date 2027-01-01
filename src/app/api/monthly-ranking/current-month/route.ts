import { NextResponse } from "next/server"
import { getKoreaYearMonth } from "@/lib/sg-ranking/date-range"
import {
  getCurrentMonthCache,
  getLastRefreshedAt,
  hasCollectedCurrentMonth,
  isRankingDelayed,
} from "@/lib/sg-ranking/ranking-cache"
import { ensureFreshCache, refreshRankingCache } from "@/lib/sg-ranking/cron-refresh"

export const dynamic = "force-dynamic"

export async function GET() {
  await ensureFreshCache()

  let cached = getCurrentMonthCache()

  if (!cached) {
    await refreshRankingCache()
    cached = getCurrentMonthCache()
  }

  const period = getKoreaYearMonth()
  const delayed = isRankingDelayed()
  const updatedAt = getLastRefreshedAt()?.toISOString() ?? null

  if (!cached || cached.year !== period.year || cached.month !== period.month) {
    return NextResponse.json({
      success: true,
      year: period.year,
      month: period.month,
      data: [],
      stale: delayed,
      status: delayed ? "delayed" : "waiting",
      updatedAt,
      message: delayed
        ? "순위 갱신이 지연되고 있습니다."
        : "이번 달 순위 집계 대기 중",
    })
  }

  const collected = hasCollectedCurrentMonth(period.year, period.month)
  const empty = collected && cached.ranking.length === 0
  const status = delayed ? "delayed" : empty ? "empty" : cached.ranking.length ? "ready" : "waiting"

  return NextResponse.json({
    success: true,
    stale: delayed,
    year: cached.year,
    month: cached.month,
    data: cached.ranking.slice(0, 100),
    status,
    updatedAt,
  })
}
