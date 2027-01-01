import { NextResponse } from "next/server"
import {
  getDisplaySettingsView,
} from "@/lib/db/display-settings"
import { getDisplayUnitByCode } from "@/lib/db/display-units"
import {
  getUnitBroadcastState,
  toAdminBroadcastFields,
} from "@/lib/display/resolve-broadcast-state"

export const dynamic = "force-dynamic"

type RouteContext = {
  params: Promise<{ code: string }>
}


function settingsWithBroadcast(unitId: number) {
  const settings = getDisplaySettingsView(unitId)
  return {
    ...settings,
    ...toAdminBroadcastFields(getUnitBroadcastState(unitId)),
  }
}

export async function GET(_request: Request, context: RouteContext) {
  try {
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
      data: settingsWithBroadcast(unit.id),
    })
  } catch (error) {
    console.error("[admin/display-units/settings] GET failed:", error)
    return NextResponse.json(
      { success: false, error: "설정 조회에 실패했습니다." },
      { status: 500 },
    )
  }
}

// A scene must be applied atomically through the scene endpoint.
export function PATCH() {
  return NextResponse.json({ success: false, error: "장면 관리에서 송출 화면을 적용해 주세요." }, { status: 409 })
}
