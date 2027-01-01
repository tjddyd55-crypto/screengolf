import { getDb } from "./sqlite"
import { getDisplaySceneById, listDisplayScenes } from "./display-scenes"
import { getDisplaySettings } from "./display-settings"
import {
  clampDurationSec,
  DEFAULT_ROTATION_DURATION_SEC,
} from "@/lib/club-display/rotation"

export type DisplayRotationSettings = {
  display_unit_id: number
  enabled: boolean
  loop_enabled: boolean
  skip_empty: boolean
  emergency_notice_priority: boolean
  restore_scene_id: number | null
  updated_at: string
}

export type DisplayRotationItem = {
  id: number
  display_unit_id: number
  scene_id: number
  enabled: boolean
  duration_sec: number
  sort_order: number
}

type SettingsRow = {
  display_unit_id: number
  enabled: number
  loop_enabled: number
  skip_empty: number
  emergency_notice_priority: number
  restore_scene_id: number | null
  updated_at: string
}

type ItemRow = {
  id: number
  display_unit_id: number
  scene_id: number
  enabled: number
  duration_sec: number
  sort_order: number
}

function mapSettings(row: SettingsRow): DisplayRotationSettings {
  return {
    display_unit_id: row.display_unit_id,
    enabled: row.enabled === 1,
    loop_enabled: row.loop_enabled === 1,
    skip_empty: row.skip_empty === 1,
    emergency_notice_priority: row.emergency_notice_priority === 1,
    restore_scene_id: row.restore_scene_id,
    updated_at: row.updated_at,
  }
}

function mapItem(row: ItemRow): DisplayRotationItem {
  return {
    ...row,
    enabled: row.enabled === 1,
  }
}

export function getRotationSettings(
  unitId: number,
): DisplayRotationSettings {
  const row = getDb()
    .prepare(
      `SELECT display_unit_id, enabled, loop_enabled, skip_empty,
              emergency_notice_priority, restore_scene_id, updated_at
       FROM display_rotation_settings WHERE display_unit_id = ?`,
    )
    .get(unitId) as SettingsRow | undefined

  if (row) return mapSettings(row)

  return {
    display_unit_id: unitId,
    enabled: false,
    loop_enabled: true,
    skip_empty: true,
    emergency_notice_priority: true,
    restore_scene_id: null,
    updated_at: new Date().toISOString(),
  }
}

export function listRotationItems(unitId: number): DisplayRotationItem[] {
  const rows = getDb()
    .prepare(
      `SELECT id, display_unit_id, scene_id, enabled, duration_sec, sort_order
       FROM display_rotation_items
       WHERE display_unit_id = ?
       ORDER BY sort_order ASC, id ASC`,
    )
    .all(unitId) as ItemRow[]
  return rows.map(mapItem)
}

export function saveRotationConfig(input: {
  unitId: number
  enabled: boolean
  loopEnabled: boolean
  skipEmpty: boolean
  emergencyNoticePriority: boolean
  items: Array<{
    sceneId: number
    enabled: boolean
    durationSec: number
  }>
}): { settings: DisplayRotationSettings; items: DisplayRotationItem[] } {
  const scenes = listDisplayScenes(input.unitId)
  const sceneIds = new Set(scenes.map((scene) => scene.id))

  for (const item of input.items) {
    if (!sceneIds.has(item.sceneId)) {
      throw new Error("다른 전광판의 Scene은 순환에 넣을 수 없습니다.")
    }
    const scene = getDisplaySceneById(item.sceneId)
    if (!scene || !scene.is_active) {
      throw new Error("비활성 Scene은 순환에 넣을 수 없습니다.")
    }
  }

  const current = getDisplaySettings(input.unitId)
  const previous = getRotationSettings(input.unitId)
  const restoreSceneId =
    input.enabled && !previous.enabled
      ? current.current_scene_id
      : previous.restore_scene_id

  const run = getDb().transaction(() => {
    getDb()
      .prepare(
        `INSERT INTO display_rotation_settings (
           display_unit_id, enabled, loop_enabled, skip_empty,
           emergency_notice_priority, restore_scene_id, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(display_unit_id) DO UPDATE SET
           enabled = excluded.enabled,
           loop_enabled = excluded.loop_enabled,
           skip_empty = excluded.skip_empty,
           emergency_notice_priority = excluded.emergency_notice_priority,
           restore_scene_id = excluded.restore_scene_id,
           updated_at = datetime('now')`,
      )
      .run(
        input.unitId,
        input.enabled ? 1 : 0,
        input.loopEnabled ? 1 : 0,
        input.skipEmpty ? 1 : 0,
        input.emergencyNoticePriority ? 1 : 0,
        restoreSceneId,
      )

    getDb()
      .prepare("DELETE FROM display_rotation_items WHERE display_unit_id = ?")
      .run(input.unitId)

    const insert = getDb().prepare(
      `INSERT INTO display_rotation_items (
         display_unit_id, scene_id, enabled, duration_sec, sort_order
       ) VALUES (?, ?, ?, ?, ?)`,
    )
    input.items.forEach((item, index) => {
      insert.run(
        input.unitId,
        item.sceneId,
        item.enabled ? 1 : 0,
        clampDurationSec(item.durationSec || DEFAULT_ROTATION_DURATION_SEC),
        index + 1,
      )
    })
  })
  run()

  return {
    settings: getRotationSettings(input.unitId),
    items: listRotationItems(input.unitId),
  }
}

export function disableRotation(unitId: number): DisplayRotationSettings {
  getDb()
    .prepare(
      `INSERT INTO display_rotation_settings (
         display_unit_id, enabled, updated_at
       ) VALUES (?, 0, datetime('now'))
       ON CONFLICT(display_unit_id) DO UPDATE SET
         enabled = 0,
         updated_at = datetime('now')`,
    )
    .run(unitId)
  return getRotationSettings(unitId)
}
