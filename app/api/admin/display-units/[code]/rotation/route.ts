import { NextResponse } from "next/server"
import { getDisplayUnitByCode } from "@/lib/db/display-units"
import {
  disableRotation,
  getRotationSettings,
  listRotationItems,
  saveRotationConfig,
} from "@/lib/db/display-rotation"
import { applyDisplayScene, getRankingScene } from "@/lib/db/display-scenes"
import { listDisplayScenes } from "@/lib/db/display-scenes"
import { PROPOSED_MONITOR2_ROTATION } from "@/lib/club-display/rotation"

export const dynamic = "force-dynamic"

type RouteContext = {
  params: Promise<{ code: string }>
}

export async function GET(_request: Request, context: RouteContext) {
  const { code } = await context.params
  const unit = getDisplayUnitByCode(code)
  if (!unit) {
    return NextResponse.json(
      { success: false, error: "전광판을 찾을 수 없습니다." },
      { status: 404 },
    )
  }

  return NextResponse.json({
    success: true,
    data: {
      settings: getRotationSettings(unit.id),
      items: listRotationItems(unit.id),
      scenes: listDisplayScenes(unit.id).filter((scene) => scene.is_active),
      proposed: PROPOSED_MONITOR2_ROTATION,
    },
  })
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    const { code } = await context.params
    const unit = getDisplayUnitByCode(code)
    if (!unit) {
      return NextResponse.json(
        { success: false, error: "전광판을 찾을 수 없습니다." },
        { status: 404 },
      )
    }

    const body = (await request.json()) as {
      enabled?: boolean
      loopEnabled?: boolean
      skipEmpty?: boolean
      emergencyNoticePriority?: boolean
      items?: Array<{
        sceneId: number
        enabled: boolean
        durationSec: number
      }>
    }

    const saved = saveRotationConfig({
      unitId: unit.id,
      enabled: Boolean(body.enabled),
      loopEnabled: body.loopEnabled ?? true,
      skipEmpty: body.skipEmpty ?? true,
      emergencyNoticePriority: body.emergencyNoticePriority ?? true,
      items: body.items ?? [],
    })

    return NextResponse.json({ success: true, data: saved })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "순환 설정 저장에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { code } = await context.params
    const unit = getDisplayUnitByCode(code)
    if (!unit) {
      return NextResponse.json(
        { success: false, error: "전광판을 찾을 수 없습니다." },
        { status: 404 },
      )
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: "apply" | "restore"
    }

    if (body.action === "restore") {
      const settings = getRotationSettings(unit.id)
      disableRotation(unit.id)
      const restoreId = settings.restore_scene_id
      const ranking = getRankingScene(unit.id)
      const targetId = restoreId ?? ranking?.id
      if (targetId) applyDisplayScene(targetId)
      return NextResponse.json({
        success: true,
        data: { restoredSceneId: targetId ?? null },
      })
    }

    const current = getRotationSettings(unit.id)
    const items = listRotationItems(unit.id)
    saveRotationConfig({
      unitId: unit.id,
      enabled: true,
      loopEnabled: current.loop_enabled,
      skipEmpty: current.skip_empty,
      emergencyNoticePriority: current.emergency_notice_priority,
      items: items.map((item) => ({
        sceneId: item.scene_id,
        enabled: item.enabled,
        durationSec: item.duration_sec,
      })),
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "순환 송출 적용에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
