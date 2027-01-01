import { scrapeMonthlyPlayers } from "./admin-scraper"
import { generateRanking, takeTop } from "./ranking-generator"
import { closePhase, getKoreaYearMonth, getMonthKey } from "./date-range"
import { hasFinalRankingSnapshot } from "@/lib/db/ranking-snapshots"
import {
  getCurrentMonthCache, getLastRefreshedAt, markRankingDelayed,
  setCurrentMonthCache, setLastMonthSnapshot,
} from "./ranking-cache"

const REFRESH_INTERVAL_MS = 5 * 60 * 1000
const requests = new Map<string, Promise<void>>()
let newestLiveRequest = 0

async function collect(started: Date) {
  const { year, month } = getKoreaYearMonth(started)
  const phase = closePhase(started)
  const pages = phase === "close" ? [] as string[] : undefined
  try {
    const fetchPlayers = () => scrapeMonthlyPlayers(year, month, pages)
    const players = await fetchPlayers().catch(async error => {
      // A retry must still start inside the original closing minute.
      if (!pages || closePhase() !== "close") throw error
      pages.length = 0
      return fetchPlayers()
    })
    const ranking = generateRanking(players)
    const end = new Date()
    const current = getKoreaYearMonth(end)
    // Never use a cross-month or cross-cutoff response as evidence.
    if (year !== current.year || month !== current.month) return
    if (started.getTime() >= newestLiveRequest) {
      newestLiveRequest = started.getTime()
      setCurrentMonthCache(year, month, ranking)
    }
    if (!ranking.length || phase === "after" || (phase === "before" && closePhase(end) !== "before")) return
    if (phase === "close" && !pages?.length) return
    setLastMonthSnapshot({
      year, month, ranking, top5: takeTop(ranking, 5),
      sourceCount: players.length, validCount: ranking.length,
      status: phase === "close" ? "FINAL" : "RECOVERED",
      capturedAt: started,
      completedAt: end,
      closeBasisAt: phase === "close" ? started : null,
      pages,
    })
  } catch (error) {
    if (started.getTime() >= newestLiveRequest) markRankingDelayed()
    console.error("[ranking] collection failed", error instanceof Error ? error.name : "unknown")
  }
}

export function refreshRankingCache(): Promise<void> {
  const started = new Date()
  const { year, month } = getKoreaYearMonth(started)
  const key = getMonthKey(year, month) + ":" + closePhase(started)
  const pending = requests.get(key)
  if (pending) return pending
  const job = collect(started).finally(() => requests.delete(key))
  requests.set(key, job)
  return job
}

export async function ensureFreshCache(maxAgeMs = REFRESH_INTERVAL_MS) {
  const now = new Date()
  const last = getLastRefreshedAt()
  const { year, month } = getKoreaYearMonth(now)
  const cached = getCurrentMonthCache()
  if (!last || cached?.year !== year || cached.month !== month ||
      now.getTime() - last.getTime() >= maxAgeMs ||
      (closePhase(now) === "close" && !hasFinalRankingSnapshot(getMonthKey(year, month)))) {
    await refreshRankingCache()
  }
}

let cronTimer: ReturnType<typeof setTimeout> | null = null

// Align to the wall clock even when the process started at 23:48.
export function startCronRefresh() {
  if (cronTimer !== null) return
  const tick = () => {
    const now = Date.now()
    const delay = 60000 - (now % 60000)
    cronTimer = setTimeout(tick, delay)
    const aligned = Math.floor(now / 60000) % 5 === 0
    void ensureFreshCache(aligned ? 0 : REFRESH_INTERVAL_MS)
      .catch(() => console.error("[ranking] refresh failed"))
  }
  tick()
}

export function stopCronRefresh() {
  if (cronTimer !== null) clearTimeout(cronTimer)
  cronTimer = null
}

export function getLastRefreshed() {
  return getLastRefreshedAt()
}
