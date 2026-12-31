import { NextResponse } from "next/server"
import { resolveDisplayStateWithRotation } from "@/lib/display/resolve-rotation-state"
import type { DisplayStatePayload } from "@/lib/display/types"

export const dynamic = "force-dynamic"

function withBroadcastMeta(state: DisplayStatePayload) {
  if (state.mode === "off") {
    return {
      broadcastStatus: state.broadcastStatus,
      hasRenderableContent: state.hasRenderableContent,
    }
  }
  return {
    broadcastStatus: state.broadcastStatus ?? ("BROADCASTING" as const),
    hasRenderableContent: state.hasRenderableContent ?? true,
  }
}

export async function GET() {
  try {
    const { state, rotation } = resolveDisplayStateWithRotation()
    return NextResponse.json({
      success: true,
      ...state,
      ...withBroadcastMeta(state),
      rotation,
    })
  } catch (error) {
    console.error("[display-state] GET failed:", error)
    return NextResponse.json({ success: false, error: "송출 상태 갱신 지연" }, { status: 503 })
  }
}
