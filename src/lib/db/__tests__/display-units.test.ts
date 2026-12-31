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

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gajaranking-du-"))
  tempDirs.push(dir)
  const dbPath = path.join(dir, "store.db")

  vi.resetModules()
  process.env.STORE_DB_PATH = dbPath
  process.env.DATA_DIR = dir

  const sqlite = await import("@/lib/db/sqlite")
  const units = await import("@/lib/db/display-units")
  const scenes = await import("@/lib/db/display-scenes")
  const settings = await import("@/lib/db/display-settings")
  const resolve = await import("@/lib/display/resolve-display-state")
  const broadcast = await import("@/lib/display/resolve-broadcast-state")

  closeDbForTests = sqlite.closeDbForTests
  sqlite.getDb()

  return { ...units, ...scenes, ...settings, ...resolve, ...broadcast }
}

describe("display units multi-instance", () => {
  afterEach(() => {
    if (closeDbForTests) {
      closeDbForTests()
      closeDbForTests = null
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (!dir) continue
      try {
        fs.rmSync(dir, { recursive: true, force: true })
      } catch {
        // Windows may keep a brief lock on deleted WAL files
      }
    }
    vi.resetModules()
    delete process.env.STORE_DB_PATH
    delete process.env.DATA_DIR
  })

  it("isolates legacy and mock 1002 from live check-in 1 across reloads", async () => {
    const api = await loadWithTempDb()
    const id = api.listDisplayUnits()[0].id
    const { getDb } = await import("@/lib/db/sqlite")
    const { getEventCursor, saveEventCursor } = await import("@/lib/db/display-event-cursors")
    getDb().prepare("INSERT INTO display_event_cursors(display_unit_id,last_cursor) VALUES (?, '1002')").run(id)
    saveEventCursor(id, "mock", "1002", "1002")
    expect(getEventCursor(id, "live").last_cursor).toBeNull()
    saveEventCursor(id, "live", "1", "1")
    closeDbForTests?.()
    expect(getEventCursor(id, "live").last_cursor).toBe("1")
    expect(getEventCursor(id, "mock").last_cursor).toBe("1002")
    expect(getDb().prepare("SELECT last_cursor FROM display_event_cursors WHERE display_unit_id = ?").get(id)).toEqual({ last_cursor: "1002" })
  })

  it("ignores stale browser offsets and refuses late mock acknowledgments", async () => {
    await loadWithTempDb()
    const fetchClubEvents = vi.fn(async () => ({
      source: "live", stale: false, data: { cursor: 1, events: [{ id: 1, type: "checkin" }] },
    }))
    vi.doMock("@/lib/club-display/client", () => ({ fetchClubEvents }))
    vi.doMock("@/lib/club-display/env", () => ({ getClubApiRuntimeConfig: () => ({ useMock: false }) }))
    try {
      const { GET, POST } = await import("@/app/api/club-display/events/route")
      const url = "http://localhost/api/club-display/events?unit=display-1&after=1002"
      const ack = (stream: string, lastEventId: string) => POST(new Request(url, {
        method: "POST", body: JSON.stringify({ stream, lastEventId }),
      }))
      expect((await ack("mock", "1002")).status).toBe(409)
      const first = await (await GET(new Request(url))).json()
      expect(fetchClubEvents).toHaveBeenCalledWith(null, "display-1")
      expect(first.data.events).toHaveLength(1)
      expect((await ack(first.stream, "1")).status).toBe(200)
      expect((await (await GET(new Request(url))).json()).data.events).toHaveLength(0)
    } finally {
      vi.doUnmock("@/lib/club-display/client")
      vi.doUnmock("@/lib/club-display/env")
    }
  })

  it("seeds display-1 and display-2 with independent settings", async () => {
    const api = await loadWithTempDb()

    const list = api.listDisplayUnits()
    expect(list.map((u) => u.code)).toEqual(["display-1", "display-2"])

    const unit1 = api.getDisplayUnitByCode("display-1")!
    const unit2 = api.getDisplayUnitByCode("display-2")!

    const s1 = api.getDisplaySettings(unit1.id)
    const s2 = api.getDisplaySettings(unit2.id)
    expect(s1.display_unit_id).toBe(unit1.id)
    expect(s2.display_unit_id).toBe(unit2.id)
    expect(s1.mode).toBe("ranking")
    expect(s2.mode).toBe("ranking")

    const scenes1 = api.listDisplayScenes(unit1.id)
    const scenes2 = api.listDisplayScenes(unit2.id)
    expect(scenes1.length).toBeGreaterThanOrEqual(1)
    expect(scenes2.length).toBe(4)
    expect(scenes2.every((s) => s.display_unit_id === unit2.id)).toBe(true)
  })

  it("keeps unit1 apply isolated from unit2", async () => {
    const api = await loadWithTempDb()
    const unit1 = api.getDisplayUnitByCode("display-1")!
    const unit2 = api.getDisplayUnitByCode("display-2")!

    const ranking1 = api
      .listDisplayScenes(unit1.id)
      .find((s) => s.mode === "ranking")!
    const ranking2 = api
      .listDisplayScenes(unit2.id)
      .find((s) => s.mode === "ranking")!

    api.applyDisplayScene(ranking1.id)
    api.applyDisplayScene(ranking2.id)

    expect(api.getDisplaySettings(unit1.id).current_scene_id).toBe(ranking1.id)
    expect(api.getDisplaySettings(unit2.id).current_scene_id).toBe(ranking2.id)

    api.updateDisplaySettings(
      { mode: "ranking", current_scene_id: null },
      unit1.id,
    )
    expect(api.getDisplaySettings(unit1.id).current_scene_id).toBeNull()
    expect(api.getDisplaySettings(unit2.id).current_scene_id).toBe(ranking2.id)

    const state1 = api.resolveDisplayState()
    const state2 = api.resolveDisplayState("display-2")
    // Scene-only: current_scene_id 없으면 WAITING (raw mode만으로 송출하지 않음)
    expect(state1.mode).toBe("off")
    expect(state1.broadcastStatus).toBe("WAITING")
    expect(state2.mode).toBe("ranking")
    expect(state2.broadcastStatus).toBe("BROADCASTING")
  })

  it("rejects soft-delete of display-1", async () => {
    const api = await loadWithTempDb()
    const unit1 = api.getDisplayUnitByCode("display-1")!
    expect(() => api.deactivateDisplayUnit(unit1.id)).toThrow(
      /기본 전광판은 비활성화할 수 없습니다/,
    )
  })

  it("rejects soft-delete of display-2", async () => {
    const api = await loadWithTempDb()
    const unit2 = api.getDisplayUnitByCode("display-2")!
    expect(() => api.deactivateDisplayUnit(unit2.id)).toThrow(
      /기본 전광판은 비활성화할 수 없습니다/,
    )
  })

  it("allows reactivating protected display-2", async () => {
    const api = await loadWithTempDb()
    const sqlite = await import("@/lib/db/sqlite")
    const unit2 = api.getDisplayUnitByCode("display-2")!
    const ranking = api
      .listDisplayScenes(unit2.id)
      .find((scene) => scene.mode === "ranking")!
    api.applyDisplayScene(ranking.id)

    // 보호 Unit은 soft-deactivate API가 막히므로 DB로 비활성 상태만 재현
    sqlite
      .getDb()
      .prepare(
        "UPDATE display_units SET is_active = 0 WHERE id = ?",
      )
      .run(unit2.id)

    expect(api.getDisplayUnitByCode("display-2")!.is_active).toBe(false)
    expect(api.getUnitBroadcastState(unit2.id).status).toBe("WAITING")

    const activated = api.activateDisplayUnit(unit2.id)
    expect(activated.is_active).toBe(true)
    expect(api.getUnitBroadcastState(unit2.id).status).toBe("BROADCASTING")
    expect(api.resolveDisplayState("display-2").mode).toBe("ranking")
  })

  it("rejects deactivating protected unit via updateDisplayUnit", async () => {
    const api = await loadWithTempDb()
    const unit2 = api.getDisplayUnitByCode("display-2")!
    expect(() =>
      api.updateDisplayUnit(unit2.id, { is_active: false }),
    ).toThrow(/기본 전광판은 비활성화할 수 없습니다/)
  })

  it("rejects hard-delete of display-1 and display-2", async () => {
    const api = await loadWithTempDb()
    expect(() => api.deleteDisplayUnitByCode("display-1")).toThrow(
      /기본 전광판은 삭제할 수 없습니다/,
    )
    expect(() => api.deleteDisplayUnitByCode("display-2")).toThrow(
      /기본 전광판은 삭제할 수 없습니다/,
    )
    expect(api.getDisplayUnitByCode("display-1")).not.toBeNull()
    expect(api.getDisplayUnitByCode("display-2")).not.toBeNull()
  })

  it("hard-deletes user unit settings and scenes only", async () => {
    const api = await loadWithTempDb()
    const sqlite = await import("@/lib/db/sqlite")
    const db = sqlite.getDb()

    const unit1 = api.getDisplayUnitByCode("display-1")!
    const unit2 = api.getDisplayUnitByCode("display-2")!
    const scenes1Before = api.listDisplayScenes(unit1.id)
    const scenes2Before = api.listDisplayScenes(unit2.id)
    const settings1Before = api.getDisplaySettings(unit1.id)
    const settings2Before = api.getDisplaySettings(unit2.id)

    const assetInsert = db
      .prepare(
        `INSERT INTO display_assets (
          title, file_url, file_type, original_name, mime_type, layout_type
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "shared-image",
        "/uploads/display/shared.png",
        "image",
        "shared.png",
        "image/png",
        "full",
      )
    const assetId = Number(assetInsert.lastInsertRowid)

    const created = api.createDisplayUnit({ name: "전광판 3" })
    expect(created.code).toBe("display-3")
    const scenes3 = api.listDisplayScenes(created.id)
    expect(scenes3).toHaveLength(4)

    const fullScene = scenes3.find((scene) => scene.mode === "media_full")!
    db.prepare(
      "UPDATE display_scenes SET media_full_file_id = ? WHERE id = ?",
    ).run(assetId, fullScene.id)

    const deleted = api.deleteDisplayUnitByCode("display-3")
    expect(deleted.code).toBe("display-3")
    expect(api.getDisplayUnitByCode("display-3")).toBeNull()

    const remainingScenes3 = db
      .prepare(
        "SELECT COUNT(*) AS count FROM display_scenes WHERE display_unit_id = ?",
      )
      .get(created.id) as { count: number }
    const remainingSettings3 = db
      .prepare(
        "SELECT COUNT(*) AS count FROM display_settings WHERE display_unit_id = ?",
      )
      .get(created.id) as { count: number }

    expect(remainingScenes3.count).toBe(0)
    expect(remainingSettings3.count).toBe(0)

    const assetRow = db
      .prepare("SELECT id, title FROM display_assets WHERE id = ?")
      .get(assetId) as { id: number; title: string } | undefined
    expect(assetRow?.title).toBe("shared-image")

    expect(api.listDisplayScenes(unit1.id)).toHaveLength(scenes1Before.length)
    expect(api.listDisplayScenes(unit2.id)).toHaveLength(scenes2Before.length)
    expect(api.getDisplaySettings(unit1.id).mode).toBe(settings1Before.mode)
    expect(api.getDisplaySettings(unit2.id).mode).toBe(settings2Before.mode)
    expect(api.getDisplaySettings(unit1.id).current_scene_id).toBe(
      settings1Before.current_scene_id,
    )
    expect(api.getDisplaySettings(unit2.id).current_scene_id).toBe(
      settings2Before.current_scene_id,
    )
  })

  it("rejects invalid unit codes for hard-delete", async () => {
    const api = await loadWithTempDb()
    expect(() => api.deleteDisplayUnitByCode("not-a-unit")).toThrow(
      /올바르지 않은 전광판 코드/,
    )
    expect(() => api.deleteDisplayUnitByCode("display-999")).toThrow(
      /찾을 수 없습니다/,
    )
  })

  it("DELETE API returns 403 for protected units and 400/404 for bad codes", async () => {
    await loadWithTempDb()
    const route = await import("@/app/api/admin/display-units/[code]/route")

    const protectedRes = await route.DELETE(new Request("http://localhost"), {
      params: Promise.resolve({ code: "display-1" }),
    })
    expect(protectedRes.status).toBe(403)
    const protectedJson = (await protectedRes.json()) as { error?: string }
    expect(protectedJson.error).toBe("기본 전광판은 삭제할 수 없습니다.")

    const protected2 = await route.DELETE(new Request("http://localhost"), {
      params: Promise.resolve({ code: "display-2" }),
    })
    expect(protected2.status).toBe(403)

    const invalid = await route.DELETE(new Request("http://localhost"), {
      params: Promise.resolve({ code: "bad-code" }),
    })
    expect(invalid.status).toBe(400)

    const missing = await route.DELETE(new Request("http://localhost"), {
      params: Promise.resolve({ code: "display-999" }),
    })
    expect(missing.status).toBe(404)
  })

  it("creates additional units with default scenes", async () => {
    const api = await loadWithTempDb()
    const created = api.createDisplayUnit({ name: "전광판 3" })
    expect(created.code).toBe("display-3")

    const scenes = api.listDisplayScenes(created.id)
    expect(scenes).toHaveLength(4)
    expect(api.getDisplaySettings(created.id).mode).toBe("ranking")
  })

  it("aliases resolveDisplayState() to display-1", async () => {
    const api = await loadWithTempDb()
    const a = api.resolveDisplayState()
    const b = api.resolveDisplayState("display-1")
    expect(a).toEqual(b)
  })
})
