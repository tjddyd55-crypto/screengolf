import { fetchClubRanking, parseMonthParam } from "@/lib/club-display/client"
import { clubDisplayJson } from "@/lib/club-display/http"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const month = parseMonthParam(url.searchParams.get("month"))
  const deviceId = request.headers.get("x-display-device") ?? undefined
  const mockClubsRaw = Number(url.searchParams.get("clubs"))
  const mockClubCount =
    Number.isFinite(mockClubsRaw) && mockClubsRaw > 0 ? mockClubsRaw : undefined
  const result = await fetchClubRanking(month, deviceId, mockClubCount)
  return clubDisplayJson(result)
}
