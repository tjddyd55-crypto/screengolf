import { isClubDisplayMode } from "@/lib/admin/constants"
import { getDisplayAssetById, toPublicMedia } from "@/lib/db/display-assets"
import { getNoticeById, listNotices } from "@/lib/db/display-notices"
import { getDisplaySceneById } from "@/lib/db/display-scenes"
import {
  getRotationSettings,
  listRotationItems,
} from "@/lib/db/display-rotation"
import { getDisplayUnitByCode } from "@/lib/db/display-units"
import { selectPlayableRotationItems } from "@/lib/club-display/rotation"
import { resolveDisplayState } from "@/lib/display/resolve-display-state"
import type {
  DisplayRotationPayload,
  DisplayStatePayload,
} from "@/lib/display/types"

function resolveScenePayload(sceneId: number): DisplayStatePayload | null {
  const scene = getDisplaySceneById(sceneId)
  if (!scene || !scene.is_active) return null

  if (scene.mode === "notice" && scene.notice_id) {
    const notice = getNoticeById(scene.notice_id)
    if (!notice || !notice.is_active) return null
    return {
      mode: "notice",
      scene: { id: scene.id, name: scene.name },
      notice: {
        id: notice.id,
        title: notice.title,
        body: notice.body,
        theme: notice.theme,
      },
      broadcastStatus: "BROADCASTING",
      hasRenderableContent: true,
    }
  }

  if (scene.mode === "ranking" || isClubDisplayMode(scene.mode)) {
    return {
      mode: scene.mode,
      scene: { id: scene.id, name: scene.name },
      broadcastStatus: "BROADCASTING",
      hasRenderableContent: true,
    }
  }

  if (scene.mode === "media_full" && scene.media_full_file_id) {
    const asset = getDisplayAssetById(scene.media_full_file_id)
    if (!asset || asset.file_missing) return null
    return {
      mode: "media_full",
      scene: { id: scene.id, name: scene.name },
      media: toPublicMedia(asset),
      playback: {
        durationSec: scene.playback_duration_sec,
        advanceOnEnd: scene.advance_on_end,
        loop: scene.video_loop,
      },
      broadcastStatus: "BROADCASTING",
      hasRenderableContent: true,
    }
  }

  if (
    scene.mode === "media_split" &&
    scene.media_left_file_id &&
    scene.media_right_file_id
  ) {
    const left = getDisplayAssetById(scene.media_left_file_id)
    const right = getDisplayAssetById(scene.media_right_file_id)
    if (!left || !right || left.file_missing || right.file_missing) return null
    return {
      mode: "media_split",
      scene: { id: scene.id, name: scene.name },
      left: toPublicMedia(left),
      right: toPublicMedia(right),
      broadcastStatus: "BROADCASTING",
      hasRenderableContent: true,
    }
  }

  return null
}

function findEmergencyNotice() {
  return (
    listNotices().find(
      (notice) => notice.is_active && notice.theme === "warning",
    ) ?? null
  )
}

export function resolveRotationPayload(
  unitCode: string,
): DisplayRotationPayload | null {
  const unit = getDisplayUnitByCode(unitCode)
  if (!unit) return null

  const settings = getRotationSettings(unit.id)
  if (!settings.enabled) return null

  const items = listRotationItems(unit.id)
  const resolved = items.map((item) => {
    const scene = getDisplaySceneById(item.scene_id)
    const state = scene ? resolveScenePayload(scene.id) : null
    return {
      sceneId: item.scene_id,
      name: scene?.name ?? `Scene ${item.scene_id}`,
      durationSec: item.duration_sec,
      empty: !state,
      enabled: item.enabled,
      sortOrder: item.sort_order,
      state:
        state ??
        ({
          mode: "off",
          broadcastStatus: "WAITING",
          hasRenderableContent: false,
          scene: null,
        } satisfies DisplayStatePayload),
    }
  })

  const playable = selectPlayableRotationItems(
    resolved.map((item) => ({
      sceneId: item.sceneId,
      enabled: item.enabled,
      durationSec: item.durationSec,
      sortOrder: item.sortOrder,
      empty: item.empty,
    })),
    settings.skip_empty,
  )
  const playableIds = new Set(playable.map((item) => item.sceneId))
  const emergency = settings.emergency_notice_priority
    ? findEmergencyNotice()
    : null

  return {
    enabled: true,
    loop: settings.loop_enabled,
    skipEmpty: settings.skip_empty,
    emergencyNoticePriority: settings.emergency_notice_priority,
    startedAt: settings.updated_at,
    items: resolved
      .filter((item) => playableIds.has(item.sceneId))
      .map((item) => ({
        sceneId: item.sceneId,
        name: item.name,
        durationSec: item.durationSec,
        empty: item.empty,
        state: item.state,
      })),
    emergencyNotice: emergency
      ? {
          id: emergency.id,
          title: emergency.title,
          body: emergency.body,
          theme: emergency.theme,
        }
      : null,
  }
}

export function resolveDisplayStateWithRotation(unitCode?: string): {
  state: DisplayStatePayload
  rotation: DisplayRotationPayload | null
} {
  const state = resolveDisplayState(unitCode)
  const code = unitCode?.trim() || "display-1"
  const rotation = resolveRotationPayload(code)
  if (rotation?.emergencyNotice) {
    return {
      state: {
        mode: "notice",
        notice: rotation.emergencyNotice,
        broadcastStatus: "BROADCASTING",
        hasRenderableContent: true,
      },
      rotation,
    }
  }
  return { state, rotation }
}
