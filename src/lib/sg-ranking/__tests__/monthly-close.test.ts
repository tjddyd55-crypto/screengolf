import { expect, it, vi } from "vitest"
import fs from "node:fs"
import path from "node:path"
import os from "node:os"

it("locks 23:50 KST, ignores later SG changes and keeps the last checkpoint on missed close", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gaja-close-"))
  vi.stubEnv("DATA_DIR", dir)
  vi.stubEnv("STORE_DB_PATH", path.join(dir, "store.db"))
  vi.stubEnv("RANKING_SNAPSHOT_JSON_PATH", path.join(dir, "ranking.json"))
  vi.useFakeTimers()
  const time = (stamp: string) => vi.setSystemTime(new Date(stamp + "+09:00"))
  time("2026-12-31T23:49:55")
  let score = -3
  const scrapeMonthlyPlayers = vi.fn(async (_y: number, _m: number, pages?: string[]) => {
    if (score === 99) throw new Error("offline")
    if (pages && score === -7) vi.setSystemTime(new Date("2026-12-31T23:51:15+09:00"))
    pages?.push(JSON.stringify({ score }))
    return Array.from({ length: 12 }, (_, i) => ({
      nickname: "Test" + i, handicap: i === 0 ? score : i - 5, roundDate: "2026-12-31",
    }))
  })
  vi.doMock("../admin-scraper", () => ({ scrapeMonthlyPlayers }))
  try {
    const db = await import("@/lib/db/ranking-snapshots")
    const { getDb, closeDbForTests } = await import("@/lib/db/sqlite")
    const cron = await import("../cron-refresh")
    const { GET } = await import("@/app/api/monthly-ranking/last-month/route")
    const read = () => db.getRankingSnapshotFromDb("2026-12")
    await cron.refreshRankingCache()
    expect(read()?.status).toBe("RECOVERED")
    cron.startCronRefresh()
    score = -7
    await vi.advanceTimersByTimeAsync(5000)
    cron.stopCronRefresh()
    const original = read()
    expect(original).toMatchObject({
      status:"FINAL",
      generatedAt:"2026-12-31T14:50:00.000Z",
      collectionStartedAt:"2026-12-31T14:50:00.000Z",
      collectionCompletedAt:"2026-12-31T14:51:15.000Z",
      closeBasisAt:"2026-12-31T14:50:00.000Z",
    })
    expect(original?.ranking).toHaveLength(12)
    expect(original?.top5[0].handicap).toBe(-7)
    expect(getDb().prepare("SELECT pages_json FROM golf_close_evidence").get())
      .toEqual({ pages_json: JSON.stringify([JSON.stringify({score:-7})]) })
    score = -1
    for (const stamp of ["2026-12-31T23:55:00","2026-12-31T23:59:00","2027-01-01T00:01:00","2027-01-01T00:10:00"]) {
      time(stamp)
      await cron.refreshRankingCache()
      expect(read()).toEqual(original)
    }
    expect((await (await GET()).json()).data[0].handicap).toBe(-7)
    expect(scrapeMonthlyPlayers.mock.calls.at(-1)?.slice(0,2)).toEqual([2027,1])
    time("2027-01-31T23:47:00")
    await cron.refreshRankingCache()
    score = 99
    time("2027-01-31T23:50:00")
    await cron.refreshRankingCache()
    closeDbForTests()
    score = -9
    time("2027-02-01T00:10:00")
    await cron.refreshRankingCache()
    expect(db.getRankingSnapshotFromDb("2027-01")).toMatchObject({
      status:"RECOVERED", generatedAt:"2027-01-31T14:47:00.000Z",
    })
    expect((await (await GET()).json()).finalized).toBe(false)
    time("2027-04-01T00:10:00")
    await cron.refreshRankingCache()
    expect(read()).toEqual(original)
    expect(db.listRankingMonths()).toContain("2026-12")
    getDb().prepare("UPDATE monthly_ranking_snapshots SET ranking_json = '[]' WHERE month_key = '2027-01'").run()
    expect(db.getRankingSnapshotFromDb("2027-01")?.ranking).toHaveLength(5)
    expect(getDb().prepare("SELECT ranking_json = top5_json AS filled FROM monthly_ranking_snapshots WHERE month_key = '2027-01'").get()).toEqual({ filled: 1 })
  } finally {
    const { closeDbForTests } = await import("@/lib/db/sqlite")
    closeDbForTests()
    vi.useRealTimers()
    vi.doUnmock("../admin-scraper")
    vi.unstubAllEnvs()
    vi.resetModules()
    fs.rmSync(dir, {recursive:true, force:true})
  }
})
