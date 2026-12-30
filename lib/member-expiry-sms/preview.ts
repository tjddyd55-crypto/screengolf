import {
  getMemberExpirySmsRule,
  getMemberExpirySmsSettings,
  getPlanMessageTemplate,
  listMemberExpirySmsPlanSettings,
} from "@/lib/db/member-expiry-sms"
import { getExpirySmsMemberSnapshot } from "@/lib/member-expiry-sms/member-snapshot"
import { renderExpirySmsTemplate } from "@/lib/member-expiry-sms/template"
import {
  buildTemplateValues,
  resolveRuleTemplate,
} from "@/lib/member-expiry-sms/values"
import { listUpcomingExpirySms } from "@/lib/member-expiry-sms/upcoming"

export function previewExpirySmsForMember(input: {
  memberId: number
  ruleId: number
  templateOverride?: string | null
  now?: Date
}) {
  const settings = getMemberExpirySmsSettings()
  const member = getExpirySmsMemberSnapshot(input.memberId)
  const rule = getMemberExpirySmsRule(input.ruleId)
  if (!member) throw new Error("회원을 찾을 수 없습니다.")
  if (!rule) throw new Error("발송 규칙을 찾을 수 없습니다.")

  const template =
    input.templateOverride?.trim() ||
    resolveRuleTemplate(
      rule.message_template,
      getPlanMessageTemplate(member.plan_type_id),
    )
  const rendered = renderExpirySmsTemplate(
    template,
    buildTemplateValues({ member, settings, now: input.now }),
  )
  const expected = listUpcomingExpirySms("today", input.now).filter(
    (item) => item.rule_id === rule.id,
  )

  const planPrices = listMemberExpirySmsPlanSettings()
  void planPrices

  let expectedCost: number | null = null
  if (rendered.ok) {
    const unit =
      rendered.messageType === "SMS"
        ? settings.sms_unit_price
        : settings.lms_unit_price
    if (unit != null) expectedCost = unit * expected.length
  }

  return {
    member,
    rule,
    rendered,
    expectedCount: expected.length,
    expectedCost,
    hasUnitPrice:
      settings.sms_unit_price != null || settings.lms_unit_price != null,
  }
}
