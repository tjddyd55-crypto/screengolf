import { NextResponse } from "next/server"
import { getRankingSnapshotFromDb } from "@/lib/db/ranking-snapshots"
import { getKoreaYearMonth, getMonthKey, getPreviousMonth } from "@/lib/sg-ranking/date-range"

export const dynamic = "force-dynamic"

export async function GET() {
  const current = getKoreaYearMonth()
  const { year, month } = getPreviousMonth(current.year, current.month)
  const monthKey = getMonthKey(year, month)
  const saved = getRankingSnapshotFromDb(monthKey)
  return NextResponse.json({
    success: true, year, month, data: saved?.top5 ?? [],
    period: { year, month, monthKey, startDate: saved?.startDate, endDate: saved?.endDate },
    snapshot: saved ? {
      source: "sqlite", status: saved.status, generatedAt: saved.generatedAt,
      sourceCount: saved.sourceCount, validCount: saved.validCount,
    } : undefined,
    updatedAt: saved?.generatedAt,
    finalized: saved?.status === "FINAL",
    stale: !saved,
  })
}
