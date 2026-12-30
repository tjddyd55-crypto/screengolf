import { NextResponse } from "next/server"
import {
  countUpcomingExpirySms,
  listUpcomingExpirySms,
  type UpcomingRange,
} from "@/lib/member-expiry-sms/upcoming"
import { setMemberExpirySmsOptOut } from "@/lib/member-expiry-sms/member-snapshot"

export const dynamic = "force-dynamic"

function parseRange(value: string | null): UpcomingRange {
  if (value === "tomorrow" || value === "week") return value
  return "today"
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const range = parseRange(searchParams.get("range"))
  return NextResponse.json({
    success: true,
    data: {
      counts: countUpcomingExpirySms(),
      items: listUpcomingExpirySms(range),
      range,
    },
  })
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      memberId?: number
      optOut?: boolean
    }
    if (!body.memberId) {
      return NextResponse.json(
        { success: false, error: "회원 ID가 필요합니다." },
        { status: 400 },
      )
    }
    setMemberExpirySmsOptOut(body.memberId, Boolean(body.optOut))
    return NextResponse.json({ success: true })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "수신 설정 변경에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
