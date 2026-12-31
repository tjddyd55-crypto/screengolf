import { getClubApiRuntimeConfig } from "@/lib/club-display/env"
import { NextResponse } from "next/server"
import { fetchClubEvents } from "@/lib/club-display/client"
import { clubDisplayJson } from "@/lib/club-display/http"
import { getDisplayUnitByCode } from "@/lib/db/display-units"
import {
  getEventCursor,
  saveEventCursor,
} from "@/lib/db/display-event-cursors"
import { filterNewEvents, rememberEventIds } from "@/lib/club-display/events"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const unitCode = url.searchParams.get("unit")?.trim() || "display-1"
  const unit = getDisplayUnitByCode(unitCode)
  if (!unit) {
    return NextResponse.json(
      { success: false, error: "전광판을 찾을 수 없습니다." },
      { status: 404 },
    )
  }

  const stream = getClubApiRuntimeConfig().useMock ? "mock" : "live"
  const stored = getEventCursor(unit.id, stream)
  const after = stored.last_cursor
  const deviceId = request.headers.get("x-display-device") ?? unitCode
  const result = await fetchClubEvents(after, deviceId)

  if (!result.data) {
    return clubDisplayJson(result)
  }

  const fresh = filterNewEvents(result.data.events, {
    lastEventId: stored.last_event_id,
    seenIds: stored.last_event_id ? [stored.last_event_id] : [],
  })

  return NextResponse.json(
    {
      success: true,
      data: {
        ...result.data,
        cursor: String(result.data.cursor ?? ""),
        events: fresh,
      },
      stale: result.stale,
      lastSuccessAt: result.lastSuccessAt,
      error: result.error,
      source: result.source,
      stream,
      cursor: stored,
    },
    { headers: { "Cache-Control": "no-store" } },
  )
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    unitCode?: string
    lastEventId?: string
    stream?: string
  }
  const unit = getDisplayUnitByCode(body.unitCode?.trim() || "display-1")
  if (!unit) {
    return NextResponse.json(
      { success: false, error: "전광판을 찾을 수 없습니다." },
      { status: 404 },
    )
  }

  const stream = getClubApiRuntimeConfig().useMock ? "mock" : "live"
  if (body.stream !== stream) {
    return NextResponse.json({ success: false }, { status: 409 })
  }
  const current = getEventCursor(unit.id, stream)
  const remembered = rememberEventIds(
    {
      lastEventId: current.last_event_id,
      seenIds: current.last_event_id ? [current.last_event_id] : [],
    },
    body.lastEventId ? [String(body.lastEventId)] : [],
  )

  const saved = saveEventCursor(
    unit.id,
    stream,
    remembered.lastEventId,
    remembered.lastEventId,
  )

  return NextResponse.json({ success: true, data: saved })
}
