import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, expect, it, vi } from "vitest"
import Database from "better-sqlite3"

const tempDirs: string[] = []
let closeDbForTests: (() => void) | null = null

afterEach(() => {
  closeDbForTests?.()
  closeDbForTests = null
  vi.resetModules()
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

it("adds missing snapshot columns without inventing historical completion times", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gaja-snap-mig-"))
  tempDirs.push(dir)
  const dbPath = path.join(dir, "store.db")
  const legacy = new Database(dbPath)
  legacy.exec(`
    CREATE TABLE monthly_ranking_snapshots (
      month_key TEXT PRIMARY KEY,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      ranking_json TEXT NOT NULL DEFAULT '[]',
      top5_json TEXT NOT NULL,
      generated_at TEXT NOT NULL,
      finalized_at TEXT,
      status TEXT NOT NULL DEFAULT 'RECOVERED'
    );
    INSERT INTO monthly_ranking_snapshots (
      month_key, year, month, ranking_json, top5_json, generated_at, finalized_at, status
    ) VALUES (
      '2026-11', 2026, 11,
      '[{"rank":1,"nickname":"legacy","handicap":1}]',
      '[{"rank":1,"nickname":"legacy","handicap":1}]',
      '2026-11-30T14:50:00.000Z',
      NULL,
      'RECOVERED'
    );
  `)
  legacy.close()

  vi.resetModules()
  process.env.STORE_DB_PATH = dbPath
  process.env.DATA_DIR = dir
  const sqlite = await import("@/lib/db/sqlite")
  const snapshots = await import("@/lib/db/ranking-snapshots")
  closeDbForTests = sqlite.closeDbForTests

  const record = snapshots.getRankingSnapshotFromDb("2026-11")
  expect(record?.status).toBe("RECOVERED")
  expect(record?.top5[0]?.nickname).toBe("legacy")
  expect(record?.collectionStartedAt).toBeNull()
  expect(record?.collectionCompletedAt).toBeNull()
  expect(record?.closeBasisAt).toBeNull()

  const columns = sqlite.getDb()
    .prepare("PRAGMA table_info(monthly_ranking_snapshots)")
    .all() as Array<{ name: string }>
  const names = new Set(columns.map((column) => column.name))
  expect(names.has("updated_at")).toBe(true)
  expect(names.has("collection_started_at")).toBe(true)
  expect(names.has("collection_completed_at")).toBe(true)
  expect(names.has("close_basis_at")).toBe(true)

  const saved = snapshots.saveRankingSnapshotToDb({
    monthKey: "2026-12",
    year: 2026,
    month: 12,
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    ranking: [{ rank: 1, nickname: "final", handicap: -2 }],
    top5: [{ rank: 1, nickname: "final", handicap: -2 }],
    sourceCount: 1,
    validCount: 1,
    generatedAt: "2026-12-31T14:50:00.000Z",
    finalizedAt: "2026-12-31T14:50:00.000Z",
    collectionStartedAt: "2026-12-31T14:50:00.000Z",
    collectionCompletedAt: "2026-12-31T14:51:08.000Z",
    closeBasisAt: "2026-12-31T14:50:00.000Z",
    status: "FINAL",
  })
  expect(saved.saved).toBe(true)
  expect(snapshots.getRankingSnapshotFromDb("2026-12")).toMatchObject({
    status: "FINAL",
    collectionCompletedAt: "2026-12-31T14:51:08.000Z",
  })
  expect(snapshots.getRankingSnapshotFromDb("2026-11")?.collectionCompletedAt).toBeNull()
})
