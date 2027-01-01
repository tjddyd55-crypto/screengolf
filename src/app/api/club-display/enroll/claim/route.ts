import { NextResponse } from "next/server"
import { claimApprovedCredential } from "@/lib/db/display-enrollment"
import { deviceCookieOptions } from "@/lib/display/device-auth"
import { DEVICE_COOKIE_NAME } from "@/lib/display/device-crypto"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      deviceId?: string
      pairingCode?: string
    }
    if (!body.deviceId || !body.pairingCode) {
      return NextResponse.json(
        { success: false, error: "등록 정보가 부족합니다." },
        { status: 400 },
      )
    }

    const claimed = claimApprovedCredential({
      deviceId: body.deviceId,
      pairingCode: body.pairingCode,
    })

    if (claimed.pending) {
      return NextResponse.json({
        success: true,
        data: { status: "pending" },
      })
    }

    const response = NextResponse.json({
      success: true,
      data: { status: "approved" },
    })
    response.cookies.set(
      DEVICE_COOKIE_NAME,
      claimed.credential,
      deviceCookieOptions(request),
    )
    return response
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code !== "PAIRING_LOCKED") {
      return NextResponse.json({
        success: true,
        data: { status: "invalid", code },
      })
    }
    return NextResponse.json(
      { success: false, error: "등록 코드를 확인할 수 없습니다.", code },
      { status: 429 },
    )
  }
}
