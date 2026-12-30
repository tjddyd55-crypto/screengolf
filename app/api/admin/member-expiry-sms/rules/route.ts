import { NextResponse } from "next/server"
import {
  createMemberExpirySmsRule,
  getMemberExpirySmsSettings,
  listMemberExpirySmsRules,
} from "@/lib/db/member-expiry-sms"
import { DEFAULT_MESSAGE_TEMPLATE } from "@/lib/member-expiry-sms/constants"
import {
  assertRuleTimeInsideWindow,
  assertTemplateTokens,
  parseHour,
  parseMinute,
  parseOffsetDays,
  parseOffsetKind,
} from "@/lib/member-expiry-sms/validation"

export const dynamic = "force-dynamic"

export async function GET() {
  return NextResponse.json({
    success: true,
    data: listMemberExpirySmsRules(),
  })
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string
      enabled?: boolean
      offset_kind?: string
      offset_days?: number
      send_hour?: number
      send_minute?: number
      target_all_plans?: boolean
      plan_type_ids?: number[]
      message_template?: string
    }

    const name = body.name?.trim()
    if (!name) {
      return NextResponse.json(
        { success: false, error: "규칙 이름을 입력해 주세요." },
        { status: 400 },
      )
    }

    const offsetKind = parseOffsetKind(body.offset_kind ?? "before")
    const template = (body.message_template ?? DEFAULT_MESSAGE_TEMPLATE).trim()
    assertTemplateTokens(template)
    const sendHour = parseHour(body.send_hour ?? 10)
    const sendMinute = parseMinute(body.send_minute ?? 0)
    assertRuleTimeInsideWindow(sendHour, sendMinute, getMemberExpirySmsSettings())

    const rule = createMemberExpirySmsRule({
      name,
      enabled: body.enabled ?? true,
      offset_kind: offsetKind,
      offset_days: parseOffsetDays(offsetKind, body.offset_days ?? 3),
      send_hour: sendHour,
      send_minute: sendMinute,
      target_all_plans: body.target_all_plans ?? true,
      plan_type_ids: body.plan_type_ids ?? [],
      message_template: template,
    })

    return NextResponse.json({ success: true, data: rule }, { status: 201 })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "규칙 추가에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
