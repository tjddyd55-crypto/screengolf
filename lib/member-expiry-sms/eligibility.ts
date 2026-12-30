import type { ExclusionReason } from "@/lib/member-expiry-sms/constants"
import { parseIsoDate } from "@/lib/member-expiry-sms/kst"
import { isValidKoreanMobilePhone } from "@/lib/store-sms/store-sms-phone"

export type ExpirySmsMemberSnapshot = {
  id: number
  name: string
  nickname: string | null
  phone: string | null
  plan_type_id: number | null
  plan_name: string | null
  expires_at: string | null
  is_active: boolean
  expiry_sms_opt_out: boolean
}

export type EligibilityResult =
  | { ok: true }
  | { ok: false; reason: ExclusionReason }

export function evaluateMemberEligibility(input: {
  member: ExpirySmsMemberSnapshot | null
  ruleEnabled: boolean
  featureEnabled: boolean
  afterExpiryRule: boolean
  targetAllPlans: boolean
  planTypeIds: number[]
  expectedExpiry?: string | null
}): EligibilityResult {
  if (!input.featureEnabled) return { ok: false, reason: "feature_off" }
  if (!input.ruleEnabled) return { ok: false, reason: "rule_disabled" }
  if (input.afterExpiryRule && !input.ruleEnabled) {
    return { ok: false, reason: "after_expiry_disabled" }
  }
  if (!input.member) return { ok: false, reason: "deleted" }
  if (!input.member.is_active) return { ok: false, reason: "inactive" }
  if (input.member.expiry_sms_opt_out) return { ok: false, reason: "opt_out" }
  if (!input.member.phone?.trim()) return { ok: false, reason: "no_phone" }
  if (!isValidKoreanMobilePhone(input.member.phone)) {
    return { ok: false, reason: "invalid_phone" }
  }
  const expiry = parseIsoDate(input.member.expires_at)
  if (!expiry) return { ok: false, reason: "no_expiry" }
  if (input.expectedExpiry && expiry !== input.expectedExpiry) {
    return { ok: false, reason: "expiry_changed" }
  }
  if (!input.targetAllPlans) {
    if (
      input.member.plan_type_id == null ||
      !input.planTypeIds.includes(input.member.plan_type_id)
    ) {
      return { ok: false, reason: "plan_mismatch" }
    }
  }
  return { ok: true }
}

export function ruleAppliesToPlan(
  rule: { target_all_plans: boolean; plan_type_ids: number[] },
  planTypeId: number | null,
): boolean {
  if (rule.target_all_plans) return true
  if (planTypeId == null) return false
  return rule.plan_type_ids.includes(planTypeId)
}
