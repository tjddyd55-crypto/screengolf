import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const tempDirs: string[] = []
let closeDbForTests: (() => void) | null = null

async function loadWithTempDb() {
  if (closeDbForTests) {
    closeDbForTests()
    closeDbForTests = null
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gajaranking-club-"))
  tempDirs.push(dir)
  vi.resetModules()
  process.env.STORE_DB_PATH = path.join(dir, "store.db")
  process.env.DATA_DIR = dir
  process.env.CLUB_API_USE_MOCK = "1"

  const sqlite = await import("@/lib/db/sqlite")
  const units = await import("@/lib/db/display-units")
  const scenes = await import("@/lib/db/display-scenes")
  const resolve = await import("@/lib/display/resolve-display-state")
  closeDbForTests = sqlite.closeDbForTests
  sqlite.getDb()
  return { ...units, ...scenes, ...resolve, sqlite }
}

describe("club display sqlite modes", () => {
  afterEach(() => {
    if (closeDbForTests) {
      closeDbForTests()
      closeDbForTests = null
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (!dir) continue
      fs.rmSync(dir, { recursive: true, force: true })
    }
    vi.resetModules()
    delete process.env.STORE_DB_PATH
    delete process.env.DATA_DIR
    delete process.env.CLUB_API_USE_MOCK
  })

  it("creates club scenes without changing current ranking broadcast", async () => {
    const api = await loadWithTempDb()
    const unit1 = api.getDisplayUnitByCode("display-1")!
    const before = api.resolveDisplayState("display-1")
    expect(before.mode).toBe("ranking")

    const scene = api.createDisplayScene({
      display_unit_id: unit1.id,
      name: "동호회 QR 체크인",
      mode: "club_qr",
    })
    expect(scene.mode).toBe("club_qr")
    expect(api.resolveDisplayState("display-1").mode).toBe("ranking")

    api.applyDisplayScene(scene.id)
    expect(api.resolveDisplayState("display-1").mode).toBe("club_qr")
  })

  it("keeps golf ranking and club ranking as different modes", async () => {
    const api = await loadWithTempDb()
    const unit2 = api.getDisplayUnitByCode("display-2")!
    const ranking = api.createDisplayScene({
      display_unit_id: unit2.id,
      name: "동호회 체크인 순위",
      mode: "club_ranking",
    })
    api.applyDisplayScene(ranking.id)
    const state = api.resolveDisplayState("display-2")
    expect(state.mode).toBe("club_ranking")
    expect(state.mode).not.toBe("ranking")
  })
})
