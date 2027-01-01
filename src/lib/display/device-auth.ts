import { cookies } from "next/headers"
import {
  authenticateDeviceCredential,
  type EnrolledDevice,
} from "@/lib/db/display-enrollment"
import {
  DEVICE_COOKIE_NAME,
  DEVICE_CREDENTIAL_TTL_SEC,
} from "@/lib/display/device-crypto"

export function readDeviceCredentialFromRequest(request: Request): string | undefined {
  const cookie = request.headers.get("cookie") ?? ""
  const parts = cookie.split(";").map((item) => item.trim())
  for (const part of parts) {
    if (part.startsWith(`${DEVICE_COOKIE_NAME}=`)) {
      return decodeURIComponent(part.slice(DEVICE_COOKIE_NAME.length + 1))
    }
  }
  return undefined
}

export function authenticateDisplayRequest(
  request: Request,
): EnrolledDevice | null {
  return authenticateDeviceCredential(readDeviceCredentialFromRequest(request))
}

export async function authenticateDisplayCookies(): Promise<EnrolledDevice | null> {
  const store = await cookies()
  return authenticateDeviceCredential(store.get(DEVICE_COOKIE_NAME)?.value)
}

export function deviceCookieOptions(request: Request) {
  const secure = new URL(request.url).protocol === "https:"
  return {
    httpOnly: true,
    secure,
    sameSite: "strict" as const,
    path: "/",
    maxAge: DEVICE_CREDENTIAL_TTL_SEC,
  }
}

export function unauthorizedQrResponse() {
  return Response.json(
    {
      success: false,
      error: "승인된 입구 전광판에서만 QR을 받을 수 있습니다.",
      pairingRequired: true,
    },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  )
}
