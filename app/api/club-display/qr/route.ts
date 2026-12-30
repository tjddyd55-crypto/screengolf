import { NextResponse } from "next/server"
import { fetchClubQr } from "@/lib/club-display/client"
import { clubDisplayJson } from "@/lib/club-display/http"
import {
  authenticateDisplayRequest,
  deviceCookieOptions,
  unauthorizedQrResponse,
} from "@/lib/display/device-auth"
import { DEVICE_COOKIE_NAME } from "@/lib/display/device-crypto"
import { readDeviceCredentialFromRequest } from "@/lib/display/device-auth"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const device = authenticateDisplayRequest(request)
  if (!device) return unauthorizedQrResponse()

  const result = await fetchClubQr(device.id)
  const response = clubDisplayJson(result)
  const credential = readDeviceCredentialFromRequest(request)
  if (credential) {
    response.cookies.set(
      DEVICE_COOKIE_NAME,
      credential,
      deviceCookieOptions(request),
    )
  }
  return response
}

export async function POST() {
  return NextResponse.json(
    { success: false, error: "허용되지 않은 요청입니다." },
    { status: 405 },
  )
}
