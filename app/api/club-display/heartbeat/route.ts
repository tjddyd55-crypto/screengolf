import { NextResponse } from "next/server"
import {
  ackDeviceCommands,
  listPendingDeviceCommands,
  upsertDeviceHeartbeat,
} from "@/lib/db/display-devices"
import { postClubHeartbeat } from "@/lib/club-display/client"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      deviceId?: string
      unitCode?: string
      screen?: string
      mode?: string
      lastDataAt?: string | null
      clientVersion?: string
      lastError?: string | null
      reconnecting?: boolean
      ackCommandIds?: number[]
    }

    const deviceId = body.deviceId?.trim()
    const unitCode = body.unitCode?.trim()
    if (!deviceId || !unitCode) {
      return NextResponse.json(
        { success: false, error: "deviceId와 unitCode가 필요합니다." },
        { status: 400 },
      )
    }

    if (body.ackCommandIds?.length) {
      ackDeviceCommands(deviceId, body.ackCommandIds)
    }

    const heartbeat = upsertDeviceHeartbeat({
      deviceId,
      unitCode,
      screen: body.screen ?? null,
      mode: body.mode ?? null,
      lastDataAt: body.lastDataAt ?? null,
      clientVersion: body.clientVersion ?? "club-display-1",
      lastError: body.lastError ?? null,
      reconnecting: Boolean(body.reconnecting),
    })

    void postClubHeartbeat({
      deviceId,
      screen: body.screen ?? unitCode,
      mode: body.mode ?? "unknown",
      lastDataAt: body.lastDataAt ?? null,
      clientVersion: body.clientVersion ?? "club-display-1",
    })

    const commands = listPendingDeviceCommands(deviceId).map((command) => ({
      id: command.id,
      type: command.command_type,
    }))

    return NextResponse.json({
      success: true,
      data: {
        heartbeat,
        commands,
        monitorPowerKnown: false,
      },
    })
  } catch (error) {
    console.error("[club-display/heartbeat] POST failed:", error)
    return NextResponse.json(
      { success: false, error: "하트비트 저장에 실패했습니다." },
      { status: 500 },
    )
  }
}
