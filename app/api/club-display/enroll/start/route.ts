import { NextResponse } from "next/server"
import { startDeviceEnrollment } from "@/lib/db/display-enrollment"
import { shortenClientHint } from "@/lib/display/device-crypto"

export const dynamic = "force-dynamic"

function clientKey(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  )
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      unitCode?: string
      label?: string
    }
    const unitCode = body.unitCode?.trim() || "display-1"
    const ip = clientKey(request)
    const started = startDeviceEnrollment({
      unitCode,
      label: body.label,
      rateKey: `start:${ip}`,
      clientKey: ip,
      clientHint: shortenClientHint(request.headers.get("user-agent")),
    })
    return NextResponse.json(
      {
        success: true,
        data: {
          deviceId: started.device.id,
          label: started.device.label,
          pairingCode: started.pairingCode,
          expiresAt: started.device.pairing_expires_at,
          status: started.device.status,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (message === "RATE_LIMITED" || message === "PENDING_CAP") {
      return NextResponse.json(
        { success: false, error: "등록 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      )
    }
    return NextResponse.json(
      { success: false, error: "기기 등록을 시작하지 못했습니다." },
      { status: 500 },
    )
  }
}
