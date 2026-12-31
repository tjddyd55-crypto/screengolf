import { NextResponse } from "next/server"
import { getKoreaYearMonth } from "@/lib/sg-ranking/date-range"
import { getCurrentMonthCache, isRankingDelayed } from "@/lib/sg-ranking/ranking-cache"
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
  if (!cached || cached.year !== period.year || cached.month !== period.month) {
    return NextResponse.json({
      success: true,
      data: [],
      message: "이번 달 순위 집계 대기 중",
    })
  }

  return NextResponse.json({
    success: true,
    stale: isRankingDelayed(),
    year: cached.year,
    month: cached.month,
    data: cached.ranking.slice(0, 100),
  })
}
