import {
  getLatestSuccessfulSendAt,
  getMemberExpirySmsSendByKey,
  getMemberExpirySmsSettings,
  getPlanMessageTemplate,
  listMemberExpirySmsRules,
} from "@/lib/db/member-expiry-sms"
import { evaluateMemberEligibility } from "@/lib/member-expiry-sms/eligibility"
import {
  addDaysToIsoDate,
  getKstDateTime,
  parseIsoDate,
} from "@/lib/member-expiry-sms/kst"
import { listExpirySmsMemberSnapshots } from "@/lib/member-expiry-sms/member-snapshot"
import {
  isAfterExpiryRule,
  resolveSendDate,
  scheduledAtLabel,
} from "@/lib/member-expiry-sms/schedule"
import { renderExpirySmsTemplate } from "@/lib/member-expiry-sms/template"
import {
  buildTemplateValues,
  resolveRuleTemplate,
} from "@/lib/member-expiry-sms/values"

export type UpcomingRange = "today" | "tomorrow" | "week"

export type UpcomingExpirySmsItem = {
  member_id: number
  member_name: string
  phone: string | null
  plan_name: string | null
  expiry_date: string
  rule_id: number
  rule_name: string
  scheduled_at: string
  preview: string | null
  preview_error: string | null
  bytes: number | null
  message_type: "SMS" | "LMS" | null
  opt_out: boolean
}

function rangeDates(range: UpcomingRange, today: string): string[] {
  if (range === "today") return [today]
  if (range === "tomorrow") return [addDaysToIsoDate(today, 1)]
  return Array.from({ length: 7 }, (_, index) => addDaysToIsoDate(today, index))
}

export function listUpcomingExpirySms(
  range: UpcomingRange,
  now: Date = new Date(),
): UpcomingExpirySmsItem[] {
  const settings = getMemberExpirySmsSettings()
  const today = getKstDateTime(now).date
  const dates = new Set(rangeDates(range, today))
  const rules = listMemberExpirySmsRules().filter((rule) => rule.enabled)
  const members = listExpirySmsMemberSnapshots()
  const items: UpcomingExpirySmsItem[] = []

  for (const member of members) {
    const expiry = parseIsoDate(member.expires_at)
    if (!expiry) continue

    for (const rule of rules) {
      const sendDate = resolveSendDate(expiry, {
        offsetKind: rule.offset_kind,
        offsetDays: rule.offset_days,
      })
      if (!sendDate || !dates.has(sendDate)) continue

      const already = getMemberExpirySmsSendByKey({
        memberId: member.id,
        expiryDate: expiry,
        ruleId: rule.id,
      })
      if (already && already.status !== "excluded") continue

      const eligibility = evaluateMemberEligibility({
        member,
        ruleEnabled: rule.enabled,
        featureEnabled: true,
        afterExpiryRule: isAfterExpiryRule({ offsetKind: rule.offset_kind }),
        targetAllPlans: rule.target_all_plans,
        planTypeIds: rule.plan_type_ids,
        expectedExpiry: expiry,
      })
      if (!eligibility.ok) continue

      const rendered = renderExpirySmsTemplate(
        resolveRuleTemplate(
          rule.message_template,
          getPlanMessageTemplate(member.plan_type_id),
        ),
        buildTemplateValues({ member, settings, now, asOfDate: sendDate }),
      )

      items.push({
        member_id: member.id,
        member_name: member.name,
        phone: member.phone,
        plan_name: member.plan_name,
        expiry_date: expiry,
        rule_id: rule.id,
        rule_name: rule.name,
        scheduled_at: scheduledAtLabel(
          sendDate,
          rule.send_hour,
          rule.send_minute,
        ),
        preview: rendered.ok ? rendered.message : null,
        preview_error: rendered.ok
          ? null
          : `필수 치환 값 누락: ${rendered.missing.join(", ")}`,
        bytes: rendered.ok ? rendered.bytes : null,
        message_type: rendered.ok ? rendered.messageType : null,
        opt_out: member.expiry_sms_opt_out,
      })
    }
  }

  return items.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
}

export function countUpcomingExpirySms(now: Date = new Date()): {
  today: number
  tomorrow: number
  week: number
} {
  return {
    today: listUpcomingExpirySms("today", now).length,
    tomorrow: listUpcomingExpirySms("tomorrow", now).length,
    week: listUpcomingExpirySms("week", now).length,
  }
}

export function getMemberExpirySmsScheduleInfo(
  memberId: number,
  now: Date = new Date(),
): {
  last_sent_at: string | null
  next_scheduled_at: string | null
  applied: boolean
} {
  const member = listExpirySmsMemberSnapshots().find((row) => row.id === memberId)
  if (!member) {
    return { last_sent_at: null, next_scheduled_at: null, applied: false }
  }

  const lastSent = getLatestSuccessfulSendAt(memberId)
  const applied =
    member.is_active &&
    !member.expiry_sms_opt_out &&
    Boolean(parseIsoDate(member.expires_at))

  const today = getKstDateTime(now).date
  const expiry = parseIsoDate(member.expires_at)
  let next: string | null = null

  if (applied && expiry) {
    const candidates = listMemberExpirySmsRules()
      .filter((rule) => rule.enabled)
      .map((rule) => {
        const sendDate = resolveSendDate(expiry, {
          offsetKind: rule.offset_kind,
          offsetDays: rule.offset_days,
        })
        if (!sendDate || sendDate < today) return null
        const already = getMemberExpirySmsSendByKey({
          memberId,
          expiryDate: expiry,
          ruleId: rule.id,
        })
        if (already && already.status === "sent") return null
        return scheduledAtLabel(sendDate, rule.send_hour, rule.send_minute)
      })
      .filter((value): value is string => Boolean(value))
      .sort()
    next = candidates[0] ?? null
  }

  return {
    last_sent_at: lastSent,
    next_scheduled_at: next,
    applied,
  }
}
