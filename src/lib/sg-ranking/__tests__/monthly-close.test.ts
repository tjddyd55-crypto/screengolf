import { expect, it, vi } from "vitest"
import fs from "node:fs"
import path from "node:path"
import os from "node:os"

it("keeps rollover provisional, retries a failed close, and retains the late winner and top ten for later months", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gaja-close-"))
  vi.stubEnv("DATA_DIR", dir)
  vi.stubEnv("STORE_DB_PATH", path.join(dir, "store.db"))
  vi.stubEnv("RANKING_SNAPSHOT_JSON_PATH", path.join(dir, "ranking.json"))
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2027-01-01T00:01:00+09:00"))
  const players = Array.from({length: 12}, (_, i) => ({
    nickname: "Test" + i, handicap: i, roundDate: "2026-12-15",
  }))
  let available = false
  const scrapeMonthlyPlayers = vi.fn(async (year: number, month: number) => {
    if (year === 2026 && month === 12) {
      return available ? [...players, { nickname: "Late", handicap: -1, roundDate: "2026-12-31" }] : []
    }
    return [{ nickname: "New", handicap: 5, roundDate: "2027-01-01" }]
  })
  vi.doMock("../admin-scraper", () => ({ scrapeMonthlyPlayers }))
  try {
    const cache = await import("../ranking-cache")
    const db = await import("@/lib/db/ranking-snapshots")
    const { refreshRankingCache } = await import("../cron-refresh")
    cache.setCurrentMonthCache(2026, 12, generate())
    function generate() {
      return players.map(({nickname, handicap}, i) => ({nickname, handicap, rank: i + 1}))
    }
    const read = () => db.getRankingSnapshotFromDb("2026-12")
    await refreshRankingCache()
    expect(read()?.status).toBe("RECOVERED")
    expect(cache.getCurrentMonthCache()?.ranking[0].nickname).toBe("New")
    vi.setSystemTime(new Date("2027-01-01T00:10:00+09:00"))
    await refreshRankingCache()
    expect(read()?.status).toBe("RECOVERED")
    available = true
    vi.setSystemTime(new Date("2027-01-02T09:00:00+09:00"))
    await refreshRankingCache()
    expect(read()).toMatchObject({ status: "FINAL", endDate: "2026-12-31", startDate: "2026-12-01" })
    expect(read()?.top5).toHaveLength(5)
    expect(read()?.top5[0].nickname).toBe("Late")
    expect(read()?.ranking[9].rank).toBe(10)
    const original = read()
    for (const month of ["02","03","04"]) {
      vi.setSystemTime(new Date("2027-" + month + "-01T00:20:00+09:00"))
      await refreshRankingCache()
    }
    expect(db.listRankingMonths()).toEqual(["2027-03","2027-02","2027-01","2026-12"])
    expect(read()).toEqual(original)
    expect(db.saveRankingSnapshotToDb({ ...original!, ranking: generate(), top5: generate().slice(0, 5) }).saved).toBe(false)
    expect(read()).toEqual(original)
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
