import { fetchClubQr } from "@/lib/club-display/client"
import { clubDisplayJson } from "@/lib/club-display/http"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const deviceId = request.headers.get("x-display-device") ?? undefined
  const result = await fetchClubQr(deviceId)
  return clubDisplayJson(result)
}
