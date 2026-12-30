import { fetchClubRewards, parseMonthParam } from "@/lib/club-display/client"
import { clubDisplayJson } from "@/lib/club-display/http"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const month = parseMonthParam(url.searchParams.get("month"))
  const deviceId = request.headers.get("x-display-device") ?? undefined
  const result = await fetchClubRewards(month, deviceId)
  return clubDisplayJson(result)
}
