import { NextResponse } from "next/server"
import { resendMemberExpirySms } from "@/lib/member-expiry-sms/dispatcher"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      sendId?: number
      confirmed?: boolean
    }
    if (!body.sendId) {
      return NextResponse.json(
        { success: false, error: "재발송 대상이 필요합니다." },
        { status: 400 },
      )
    }
    const data = await resendMemberExpirySms({
      sendId: body.sendId,
      confirmed: Boolean(body.confirmed),
    })
    return NextResponse.json({ success: true, data })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "재발송에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
