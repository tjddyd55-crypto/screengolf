import { NextResponse } from "next/server"
import { sendExpirySmsTest } from "@/lib/member-expiry-sms/test-send"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      phone?: string
      memberId?: number
      ruleId?: number
      confirmed?: boolean
      template?: string | null
    }

    const result = await sendExpirySmsTest({
      phone: body.phone ?? "",
      memberId: Number(body.memberId),
      ruleId: Number(body.ruleId),
      confirmed: Boolean(body.confirmed),
      templateOverride: body.template,
    })

    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "테스트 발송에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
