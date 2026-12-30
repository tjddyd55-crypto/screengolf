import type { MemberExpirySmsSettings } from "@/lib/db/member-expiry-sms"
import { getPlanExtensionAmount } from "@/lib/db/member-expiry-sms"
import type { ExpirySmsMemberSnapshot } from "@/lib/member-expiry-sms/eligibility"
import { diffIsoDates, getKstDateTime, parseIsoDate } from "@/lib/member-expiry-sms/kst"
import {
  formatAmountWon,
  type TemplateValues,
} from "@/lib/member-expiry-sms/template"

export function buildTemplateValues(input: {
  member: ExpirySmsMemberSnapshot
  settings: MemberExpirySmsSettings
  now?: Date
  asOfDate?: string
}): TemplateValues {
  const today = input.asOfDate ?? getKstDateTime(input.now).date
  const expiry = parseIsoDate(input.member.expires_at) ?? ""
  const remaining =
    expiry === "" ? "" : String(diffIsoDates(expiry, today))
  const amount = getPlanExtensionAmount(input.member.plan_type_id)

  return {
    이름: input.member.name.trim(),
    닉네임: input.member.nickname?.trim() ?? "",
    요금제: input.member.plan_name?.trim() ?? "",
    만기일: expiry,
    남은일수: remaining,
    연장금액: formatAmountWon(amount),
    은행명: input.settings.bank_name.trim(),
    계좌번호: input.settings.account_number.trim(),
    예금주: input.settings.account_holder.trim(),
    매장명: input.settings.store_name.trim(),
    매장전화번호: input.settings.store_phone.trim(),
  }
}

export function resolveRuleTemplate(
  ruleTemplate: string,
  planTemplate: string | null,
): string {
  return planTemplate?.trim() ? planTemplate : ruleTemplate
}
