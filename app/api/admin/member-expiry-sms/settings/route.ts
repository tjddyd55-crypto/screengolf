import { NextResponse } from "next/server"
import {
  getMemberExpirySmsSettings,
  listMemberExpirySmsPlanSettings,
  listMemberExpirySmsRules,
  updateMemberExpirySmsSettings,
  upsertMemberExpirySmsPlanSetting,
} from "@/lib/db/member-expiry-sms"
import { listPlanTypes } from "@/lib/db/store-plan-types"
import {
  parseGraceMinutes,
  parseOptionalPrice,
  assertRuleTimeInsideWindow,
  parseSendWindow,
} from "@/lib/member-expiry-sms/validation"
import { getStoreSmsModeLabel } from "@/lib/store-sms/store-sms-env"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    return NextResponse.json({
      success: true,
      data: {
        settings: getMemberExpirySmsSettings(),
        rules: listMemberExpirySmsRules(),
        plans: listMemberExpirySmsPlanSettings(),
        planTypes: listPlanTypes(),
        smsMode: getStoreSmsModeLabel(),
      },
    })
  } catch (error) {
    console.error("[member-expiry-sms/settings] GET failed:", error)
    return NextResponse.json(
      { success: false, error: "만기 자동문자 설정을 불러오지 못했습니다." },
      { status: 500 },
    )
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as {
      enabled?: boolean
      bank_name?: string
      account_number?: string
      account_holder?: string
      store_name?: string
      store_phone?: string
      catch_up_grace_minutes?: number
      send_window_start_hour?: number
      send_window_start_minute?: number
      send_window_end_hour?: number
      send_window_end_minute?: number
      sms_unit_price?: number | null
      lms_unit_price?: number | null
      plans?: Array<{
        plan_type_id: number
        extension_amount: number | null
        message_template: string | null
      }>
    }

    const currentSettings = getMemberExpirySmsSettings()
    const windowChanged =
      body.send_window_start_hour !== undefined ||
      body.send_window_start_minute !== undefined ||
      body.send_window_end_hour !== undefined ||
      body.send_window_end_minute !== undefined
    const nextWindow = windowChanged
      ? parseSendWindow({
          startHour:
            body.send_window_start_hour ?? currentSettings.send_window_start_hour,
          startMinute:
            body.send_window_start_minute ??
            currentSettings.send_window_start_minute,
          endHour: body.send_window_end_hour ?? currentSettings.send_window_end_hour,
          endMinute:
            body.send_window_end_minute ?? currentSettings.send_window_end_minute,
        })
      : null

    if (nextWindow) {
      for (const rule of listMemberExpirySmsRules()) {
        if (!rule.enabled) continue
        assertRuleTimeInsideWindow(rule.send_hour, rule.send_minute, nextWindow)
      }
    }

    const settings = updateMemberExpirySmsSettings({
      enabled: body.enabled,
      bank_name: body.bank_name?.trim() ?? undefined,
      account_number: body.account_number?.trim() ?? undefined,
      account_holder: body.account_holder?.trim() ?? undefined,
      store_name: body.store_name?.trim() ?? undefined,
      store_phone: body.store_phone?.trim() ?? undefined,
      catch_up_grace_minutes:
        body.catch_up_grace_minutes === undefined
          ? undefined
          : parseGraceMinutes(body.catch_up_grace_minutes),
      ...(nextWindow ?? {}),
      sms_unit_price:
        body.sms_unit_price === undefined
          ? undefined
          : parseOptionalPrice(body.sms_unit_price),
      lms_unit_price:
        body.lms_unit_price === undefined
          ? undefined
          : parseOptionalPrice(body.lms_unit_price),
    })

    if (body.plans) {
      for (const plan of body.plans) {
        upsertMemberExpirySmsPlanSetting({
          plan_type_id: plan.plan_type_id,
          extension_amount:
            plan.extension_amount == null || Number.isNaN(Number(plan.extension_amount))
              ? null
              : Number(plan.extension_amount),
          message_template: plan.message_template?.trim() || null,
        })
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        settings,
        plans: listMemberExpirySmsPlanSettings(),
      },
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "설정 저장에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
