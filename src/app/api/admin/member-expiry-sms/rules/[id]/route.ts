import { NextResponse } from "next/server"
import {
  deleteMemberExpirySmsRule,
  getMemberExpirySmsRule,
  getMemberExpirySmsSettings,
  updateMemberExpirySmsRule,
} from "@/lib/db/member-expiry-sms"
import {
  assertRuleTimeInsideWindow,
  assertTemplateTokens,
  parseHour,
  parseMinute,
  parseOffsetDays,
  parseOffsetKind,
} from "@/lib/member-expiry-sms/validation"

export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params
    const ruleId = Number(id)
    const current = getMemberExpirySmsRule(ruleId)
    if (!current) {
      return NextResponse.json(
        { success: false, error: "규칙을 찾을 수 없습니다." },
        { status: 404 },
      )
    }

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

    const offsetKind = body.offset_kind
      ? parseOffsetKind(body.offset_kind)
      : current.offset_kind
    if (body.message_template !== undefined) {
      assertTemplateTokens(body.message_template)
    }

    const sendHour =
      body.send_hour === undefined ? current.send_hour : parseHour(body.send_hour)
    const sendMinute =
      body.send_minute === undefined
        ? current.send_minute
        : parseMinute(body.send_minute)
    assertRuleTimeInsideWindow(sendHour, sendMinute, getMemberExpirySmsSettings())

    const updated = updateMemberExpirySmsRule(ruleId, {
      name: body.name?.trim(),
      enabled: body.enabled,
      offset_kind: body.offset_kind ? offsetKind : undefined,
      offset_days:
        body.offset_days === undefined && body.offset_kind === undefined
          ? undefined
          : parseOffsetDays(offsetKind, body.offset_days ?? current.offset_days),
      send_hour: body.send_hour === undefined ? undefined : sendHour,
      send_minute: body.send_minute === undefined ? undefined : sendMinute,
      target_all_plans: body.target_all_plans,
      plan_type_ids: body.plan_type_ids,
      message_template: body.message_template,
    })

    return NextResponse.json({ success: true, data: updated })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "규칙 저장에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params
  const deleted = deleteMemberExpirySmsRule(Number(id))
  if (!deleted) {
    return NextResponse.json(
      { success: false, error: "규칙을 찾을 수 없습니다." },
      { status: 404 },
    )
  }
  return NextResponse.json({ success: true })
}
