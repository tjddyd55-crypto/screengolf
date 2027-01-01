import { getDb } from "./sqlite"
import {
  DISPLAY_MODES,
  DISPLAY_MODE_LABELS,
  type DisplayMode,
} from "@/lib/admin/constants"
import { getDisplayAssetById } from "./display-assets"
import { getNoticeById } from "./display-notices"
import { getDisplaySettings, clearCurrentAppliedScene } from "./display-settings"
import {
  DEFAULT_DISPLAY_UNIT_CODE,
  resolveUnitId,
} from "./display-units"
import type { DisplaySceneView } from "@/lib/display/types"
import { formatDuplicatedSceneName } from "@/lib/display/scene-list-ui"

export type DisplayScene = {
  id: number
  display_unit_id: number
  name: string
  mode: DisplayMode
  notice_id: number | null
  media_full_file_id: number | null
  media_left_file_id: number | null
  media_right_file_id: number | null
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
  playback_duration_sec: number | null
  advance_on_end: boolean
  video_loop: boolean
}

type SceneRow = {
  id: number
  display_unit_id: number
  name: string
  mode: DisplayMode
  notice_id: number | null
  media_full_file_id: number | null
  media_left_file_id: number | null
  media_right_file_id: number | null
  sort_order: number
  is_active: number
  created_at: string
  updated_at: string
  playback_duration_sec?: number | null
  advance_on_end?: number | null
  video_loop?: number | null
}

function mapScene(row: SceneRow): DisplayScene {
  return {
    ...row,
    is_active: row.is_active === 1,
    playback_duration_sec: row.playback_duration_sec ?? null,
    advance_on_end: row.advance_on_end === 1,
    video_loop: row.video_loop !== 0,
  }
}

function buildSummary(scene: DisplayScene): string {
  switch (scene.mode) {
    case "ranking":
      return "월간 골프 랭킹 화면"
    case "club_qr":
      return "동호회 QR 체크인 화면"
    case "club_ranking":
      return "동호회 체크인 순위 화면"
    case "club_rewards":
      return "동호회 상품 달성 화면"
    case "notice": {
      if (!scene.notice_id) return "공지 미설정"
      const notice = getNoticeById(scene.notice_id)
      return notice ? `공지: ${notice.title}` : "공지 없음"
    }
    case "media_full": {
      if (!scene.media_full_file_id) return "파일 미설정"
      const asset = getDisplayAssetById(scene.media_full_file_id)
      return asset ? `전체: ${asset.title}` : "파일 없음"
    }
    case "media_split": {
      const left = scene.media_left_file_id
        ? getDisplayAssetById(scene.media_left_file_id)
        : null
      const right = scene.media_right_file_id
        ? getDisplayAssetById(scene.media_right_file_id)
        : null
      return `좌: ${left?.title ?? "-"} / 우: ${right?.title ?? "-"}`
    }
    default:
      return DISPLAY_MODE_LABELS[scene.mode]
  }
}

export function validateSceneConfig(input: {
  mode: DisplayMode
  notice_id?: number | null
  media_full_file_id?: number | null
  media_left_file_id?: number | null
  media_right_file_id?: number | null
}): void {
  if (!DISPLAY_MODES.includes(input.mode)) {
    throw new Error("유효하지 않은 mode입니다.")
  }

  if (
    input.mode === "ranking" ||
    input.mode === "club_qr" ||
    input.mode === "club_ranking" ||
    input.mode === "club_rewards"
  ) {
    return
  }

  if (input.mode === "notice") {
    if (!input.notice_id) {
      throw new Error("공지사항 Scene에는 notice_id가 필요합니다.")
    }
    const notice = getNoticeById(input.notice_id)
    if (!notice) {
      throw new Error("공지사항을 찾을 수 없습니다.")
    }
    return
  }

  if (input.mode === "media_full") {
    if (!input.media_full_file_id) {
      throw new Error("가로 전체 화면 Scene에는 파일이 필요합니다.")
    }
    const asset = getDisplayAssetById(input.media_full_file_id)
    if (!asset) {
      throw new Error("전체 화면 파일을 찾을 수 없습니다.")
    }
    if (asset.file_missing) {
      throw new Error("파일이 누락된 미디어는 새로 적용할 수 없습니다.")
    }
    return
  }

  if (input.mode === "media_split") {
    if (!input.media_left_file_id || !input.media_right_file_id) {
      throw new Error("세로 2분할 Scene에는 왼쪽/오른쪽 파일이 모두 필요합니다.")
    }
    const left = getDisplayAssetById(input.media_left_file_id)
    const right = getDisplayAssetById(input.media_right_file_id)
    if (!left) {
      throw new Error("왼쪽 파일을 찾을 수 없습니다.")
    }
    if (!right) {
      throw new Error("오른쪽 파일을 찾을 수 없습니다.")
    }
    if (left.file_missing || right.file_missing) {
      throw new Error("파일이 누락된 미디어는 새로 적용할 수 없습니다.")
    }
  }
}

const SCENE_SELECT = `SELECT id, display_unit_id, name, mode, notice_id, media_full_file_id,
       media_left_file_id, media_right_file_id, sort_order, is_active, created_at, updated_at,
       playback_duration_sec, advance_on_end, video_loop
       FROM display_scenes`

export function getDisplaySceneById(id: number): DisplayScene | null {
  const row = getDb()
    .prepare(`${SCENE_SELECT} WHERE id = ?`)
    .get(id) as SceneRow | undefined

  return row ? mapScene(row) : null
}

/** unitId 생략 시 Unit1(display-1) Scene만 조회 (기존 API 호환) */
export function listDisplayScenes(unitId?: number): DisplaySceneView[] {
  const resolvedUnitId =
    unitId ?? resolveUnitId(DEFAULT_DISPLAY_UNIT_CODE)
  const settings = getDisplaySettings(resolvedUnitId)
  const rows = getDb()
    .prepare(
      `${SCENE_SELECT}
       WHERE display_unit_id = ?
       ORDER BY sort_order ASC, id ASC`,
    )
    .all(resolvedUnitId) as SceneRow[]

  return rows.map((row) => {
    const scene = mapScene(row)
    const notice = scene.notice_id ? getNoticeById(scene.notice_id) : null

    return {
      ...scene,
      is_current: settings.current_scene_id === scene.id,
      notice_title: notice?.title ?? null,
      media_full_asset: scene.media_full_file_id
        ? getDisplayAssetById(scene.media_full_file_id)
        : null,
      media_left_asset: scene.media_left_file_id
        ? getDisplayAssetById(scene.media_left_file_id)
        : null,
      media_right_asset: scene.media_right_file_id
        ? getDisplayAssetById(scene.media_right_file_id)
        : null,
      summary: buildSummary(scene),
    }
  })
}

export function createDisplayScene(input: {
  name: string
  mode: DisplayMode
  display_unit_id?: number
  notice_id?: number | null
  media_full_file_id?: number | null
  media_left_file_id?: number | null
  media_right_file_id?: number | null
  sort_order?: number
  is_active?: boolean
  playback_duration_sec?: number | null
  advance_on_end?: boolean
  video_loop?: boolean
}): DisplayScene {
  validateSceneConfig(input)

  const unitId =
    input.display_unit_id ?? resolveUnitId(DEFAULT_DISPLAY_UNIT_CODE)

  const maxSort = getDb()
    .prepare(
      `SELECT COALESCE(MAX(sort_order), 0) AS max_order
       FROM display_scenes WHERE display_unit_id = ?`,
    )
    .get(unitId) as { max_order: number }

  const result = getDb()
    .prepare(
      `INSERT INTO display_scenes (
        display_unit_id, name, mode, notice_id, media_full_file_id,
        media_left_file_id, media_right_file_id, sort_order, is_active,
        playback_duration_sec, advance_on_end, video_loop
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      unitId,
      input.name,
      input.mode,
      input.notice_id ?? null,
      input.media_full_file_id ?? null,
      input.media_left_file_id ?? null,
      input.media_right_file_id ?? null,
      input.sort_order ?? maxSort.max_order + 1,
      (input.is_active ?? true) ? 1 : 0,
      input.playback_duration_sec ?? null,
      input.advance_on_end ? 1 : 0,
      input.video_loop === false ? 0 : 1,
    )

  const scene = getDisplaySceneById(Number(result.lastInsertRowid))
  if (!scene) throw new Error("Scene 생성 후 조회에 실패했습니다.")
  return scene
}

export function updateDisplayScene(
  id: number,
  input: Partial<{
    name: string
    mode: DisplayMode
    notice_id: number | null
    media_full_file_id: number | null
    media_left_file_id: number | null
    media_right_file_id: number | null
    sort_order: number
    is_active: boolean
    playback_duration_sec: number | null
    advance_on_end: boolean
    video_loop: boolean
  }>,
): DisplayScene | null {
  const current = getDisplaySceneById(id)
  if (!current) return null

  const next = {
    mode: input.mode ?? current.mode,
    notice_id:
      input.notice_id !== undefined ? input.notice_id : current.notice_id,
    media_full_file_id:
      input.media_full_file_id !== undefined
        ? input.media_full_file_id
        : current.media_full_file_id,
    media_left_file_id:
      input.media_left_file_id !== undefined
        ? input.media_left_file_id
        : current.media_left_file_id,
    media_right_file_id:
      input.media_right_file_id !== undefined
        ? input.media_right_file_id
        : current.media_right_file_id,
  }

  validateSceneConfig(next)

  const update = getDb().transaction(() => {
    getDb()
      .prepare(
        `UPDATE display_scenes
         SET name = ?, mode = ?, notice_id = ?, media_full_file_id = ?,
             media_left_file_id = ?, media_right_file_id = ?, sort_order = ?,
             is_active = ?, playback_duration_sec = ?, advance_on_end = ?,
             video_loop = ?, updated_at = datetime('now')
         WHERE id = ?`,
      )
      .run(
        input.name ?? current.name,
        next.mode,
        next.notice_id,
        next.media_full_file_id,
        next.media_left_file_id,
        next.media_right_file_id,
        input.sort_order ?? current.sort_order,
        (input.is_active ?? current.is_active) ? 1 : 0,
        input.playback_duration_sec !== undefined
          ? input.playback_duration_sec
          : current.playback_duration_sec,
        (input.advance_on_end ?? current.advance_on_end) ? 1 : 0,
        (input.video_loop ?? current.video_loop) ? 1 : 0,
        id,
      )

    if (input.is_active === false) {
      const settings = getDisplaySettings(current.display_unit_id)
      if (settings.current_scene_id === id) {
        clearCurrentAppliedScene(current.display_unit_id)
      }
    }

    return getDisplaySceneById(id)
  })

  return update()
}

export function deactivateDisplayScene(id: number): boolean {
  const scene = getDisplaySceneById(id)
  if (!scene) return false

  const deactivate = getDb().transaction(() => {
    const settings = getDisplaySettings(scene.display_unit_id)
    if (settings.current_scene_id === id) {
      clearCurrentAppliedScene(scene.display_unit_id)
    }

    const result = getDb()
      .prepare(
        "UPDATE display_scenes SET is_active = 0, updated_at = datetime('now') WHERE id = ?",
      )
      .run(id)

    return result.changes > 0
  })

  return deactivate()
}

export function duplicateDisplayScene(id: number): DisplayScene | null {
  const scene = getDisplaySceneById(id)
  if (!scene) return null

  return createDisplayScene({
    display_unit_id: scene.display_unit_id,
    name: formatDuplicatedSceneName(scene.name),
    mode: scene.mode,
    notice_id: scene.notice_id,
    media_full_file_id: scene.media_full_file_id,
    media_left_file_id: scene.media_left_file_id,
    media_right_file_id: scene.media_right_file_id,
    is_active: true,
  })
}

/**
 * 활성 Scene의 sort_order만 일괄 갱신한다.
 * 송출 상태(current_scene_id)는 변경하지 않는다.
 */
export function reorderDisplayScenes(
  displayUnitId: number,
  orderedIds: number[],
): DisplaySceneView[] {
  const active = listDisplayScenes(displayUnitId).filter(
    (scene) => scene.is_active,
  )
  const activeIds = new Set(active.map((scene) => scene.id))

  if (
    orderedIds.length !== active.length ||
    orderedIds.some((id) => !activeIds.has(id)) ||
    new Set(orderedIds).size !== orderedIds.length
  ) {
    throw new Error("Scene 순서가 올바르지 않습니다.")
  }

  const run = getDb().transaction(() => {
    const stmt = getDb().prepare(
      `UPDATE display_scenes
       SET sort_order = ?, updated_at = datetime('now')
       WHERE id = ? AND display_unit_id = ?`,
    )
    orderedIds.forEach((id, index) => {
      stmt.run(index + 1, id, displayUnitId)
    })
  })
  run()

  return listDisplayScenes(displayUnitId)
}

export function applyDisplayScene(id: number): DisplayScene {
  const scene = getDisplaySceneById(id)
  if (!scene || !scene.is_active) {
    throw new Error("적용할 Scene을 찾을 수 없습니다.")
  }

  validateSceneConfig(scene)

  getDb()
    .prepare(
      `UPDATE display_rotation_settings
       SET enabled = 0, updated_at = datetime('now')
       WHERE display_unit_id = ?`,
    )
    .run(scene.display_unit_id)

  getDb()
    .prepare(
      `UPDATE display_settings
       SET current_scene_id = ?, mode = ?, active_notice_id = ?,
           media_full_file_id = ?, media_left_file_id = ?, media_right_file_id = ?,
           updated_at = datetime('now')
       WHERE display_unit_id = ?`,
    )
    .run(
      scene.id,
      scene.mode,
      scene.notice_id,
      scene.media_full_file_id,
      scene.media_left_file_id,
      scene.media_right_file_id,
      scene.display_unit_id,
    )

  return scene
}

export function getRankingScene(unitId?: number): DisplayScene | null {
  const resolvedUnitId =
    unitId ?? resolveUnitId(DEFAULT_DISPLAY_UNIT_CODE)

  const row = getDb()
    .prepare(
      `${SCENE_SELECT}
       WHERE display_unit_id = ? AND mode = 'ranking' AND is_active = 1
       ORDER BY sort_order ASC, id ASC
       LIMIT 1`,
    )
    .get(resolvedUnitId) as SceneRow | undefined

  return row ? mapScene(row) : null
}
