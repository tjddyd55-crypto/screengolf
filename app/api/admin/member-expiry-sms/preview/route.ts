import { NextResponse } from "next/server"
import { previewExpirySmsForMember } from "@/lib/member-expiry-sms/preview"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      memberId?: number
      ruleId?: number
      template?: string | null
    }
    if (!body.memberId || !body.ruleId) {
      return NextResponse.json(
        { success: false, error: "미리보기 대상 회원과 규칙이 필요합니다." },
        { status: 400 },
      )
    }

    const preview = previewExpirySmsForMember({
      memberId: body.memberId,
      ruleId: body.ruleId,
      templateOverride: body.template,
    })

    return NextResponse.json({ success: true, data: preview })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "미리보기에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
