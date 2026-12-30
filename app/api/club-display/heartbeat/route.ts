import { NextResponse } from "next/server"
import {
  ackDeviceCommands,
  listPendingDeviceCommands,
  upsertDeviceHeartbeat,
} from "@/lib/db/display-devices"
import { postClubHeartbeat } from "@/lib/club-display/client"
import { buildClubHeartbeatPayload } from "@/lib/club-display/heartbeat-payload"
import {
  authenticateDisplayRequest,
  deviceCookieOptions,
  readDeviceCredentialFromRequest,
} from "@/lib/display/device-auth"
import { DEVICE_COOKIE_NAME } from "@/lib/display/device-crypto"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const device = authenticateDisplayRequest(request)
    if (!device) {
      return NextResponse.json(
        { success: false, error: "승인된 전광판 기기가 아닙니다." },
        { status: 401 },
      )
    }

    const body = (await request.json()) as {
      unitCode?: string
      screen?: string
      mode?: string
      lastDataAt?: string | null
      clientVersion?: string
      lastError?: string | null
      reconnecting?: boolean
      ackCommandIds?: number[]
    }

    const unitCode = body.unitCode?.trim() || device.unit_code
    if (body.ackCommandIds?.length) {
      ackDeviceCommands(device.id, body.ackCommandIds)
    }

    const heartbeat = upsertDeviceHeartbeat({
      deviceId: device.id,
      unitCode,
      screen: body.screen ?? null,
      mode: body.mode ?? null,
      lastDataAt: body.lastDataAt ?? null,
      clientVersion: body.clientVersion ?? "club-display-1",
      lastError: body.lastError ?? null,
      reconnecting: Boolean(body.reconnecting),
    })

    void postClubHeartbeat(
      buildClubHeartbeatPayload({
        deviceId: device.id,
        label: device.label,
        unit: unitCode,
        screen: body.screen ?? unitCode,
        mode: body.mode ?? "unknown",
        lastDataAt: body.lastDataAt ?? null,
        clientVersion: body.clientVersion ?? "club-display-1",
      }),
    )

    const commands = listPendingDeviceCommands(device.id).map((command) => ({
      id: command.id,
      type: command.command_type,
    }))

    const response = NextResponse.json({
      success: true,
      data: {
        heartbeat,
        commands,
        monitorPowerKnown: false,
      },
    })
    const credential = readDeviceCredentialFromRequest(request)
    if (credential) {
      response.cookies.set(
        DEVICE_COOKIE_NAME,
        credential,
        deviceCookieOptions(request),
      )
    }
    return response
  } catch (error) {
    console.error("[club-display/heartbeat] POST failed:", error)
    return NextResponse.json(
      { success: false, error: "하트비트 저장에 실패했습니다." },
      { status: 500 },
    )
  }
}
