import {
  claimMemberExpirySmsSend,
  getMemberExpirySmsRule,
  getMemberExpirySmsSend,
  getMemberExpirySmsSettings,
  getPlanMessageTemplate,
  hasExpirySmsExclusionLog,
  insertMemberExpirySmsLog,
  listMemberExpirySmsRules,
  listStalePendingSends,
  reclaimFailedOrUnknownSend,
  releasePendingMemberExpirySmsSend,
  updateMemberExpirySmsSend,
  type MemberExpirySmsRule,
  type MemberExpirySmsSend,
  type MemberExpirySmsSettings,
} from "@/lib/db/member-expiry-sms"
import {
  EXCLUSION_REASON_LABELS,
  PENDING_STALE_MS,
  type ExclusionReason,
} from "@/lib/member-expiry-sms/constants"
import {
  evaluateMemberEligibility,
  ruleAppliesToPlan,
} from "@/lib/member-expiry-sms/eligibility"
import {
  carryOverBlockReason,
  isCarryOverMessageAccurate,
} from "@/lib/member-expiry-sms/carry-over"
import { getKstDateTime, parseIsoDate } from "@/lib/member-expiry-sms/kst"
import {
  getExpirySmsMemberSnapshot,
  listExpirySmsMemberSnapshots,
} from "@/lib/member-expiry-sms/member-snapshot"
import {
  isWithinQuietHoursWindow,
  sendWindowFromSettings,
} from "@/lib/member-expiry-sms/quiet-hours"
import {
  isAfterExpiryRule,
  resolveDispatchKind,
  resolveSendDate,
  type DispatchKind,
} from "@/lib/member-expiry-sms/schedule"
import { classifyStoreSmsSendResult } from "@/lib/member-expiry-sms/send-outcome"
import { sendExpirySms } from "@/lib/member-expiry-sms/sender"
import { renderExpirySmsTemplate } from "@/lib/member-expiry-sms/template"
import { buildTemplateValues, resolveRuleTemplate } from "@/lib/member-expiry-sms/values"
import { normalizeStoreSmsPhone } from "@/lib/store-sms/store-sms-phone"

export type DispatchSummary = {
  processed: number
  sent: number
  failed: number
  unknown: number
  excluded: number
  skipped: number
}

function emptySummary(): DispatchSummary {
  return {
    processed: 0,
    sent: 0,
    failed: 0,
    unknown: 0,
    excluded: 0,
    skipped: 0,
  }
}

function staleBeforeIso(now: Date): string {
  return new Date(now.getTime() - PENDING_STALE_MS)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ")
}

function markStalePendingUnknown(now: Date): void {
  const stale = listStalePendingSends(staleBeforeIso(now))
  for (const row of stale) {
    updateMemberExpirySmsSend(row.id, {
      status: "unknown",
      errorCode: "stale_pending",
      errorMessage:
        "발송 처리 중 서버가 중단되어 결과를 확인할 수 없습니다. 자동 재발송하지 않습니다.",
    })
    insertMemberExpirySmsLog({
      sendId: row.id,
      memberId: row.member_id,
      expiryDate: row.expiry_date,
      ruleId: row.rule_id,
      status: "unknown",
      phone: row.phone,
      memberName: row.member_name,
      planName: row.plan_name,
      ruleName: row.rule_name,
      errorCode: "stale_pending",
      errorMessage:
        "발송 처리 중 서버가 중단되어 결과를 확인할 수 없습니다. 자동 재발송하지 않습니다.",
      dryRun: row.dry_run,
    })
  }
}

function logExclusion(input: {
  memberId: number
  expiryDate: string | null
  rule: MemberExpirySmsRule
  memberName: string
  planName: string | null
  phone: string | null
  reason: ExclusionReason
}): void {
  if (
    hasExpirySmsExclusionLog({
      memberId: input.memberId,
      ruleId: input.rule.id,
      expiryDate: input.expiryDate,
      reason: input.reason,
    })
  ) {
    return
  }
  insertMemberExpirySmsLog({
    memberId: input.memberId,
    expiryDate: input.expiryDate,
    ruleId: input.rule.id,
    status: "excluded",
    phone: input.phone,
    memberName: input.memberName,
    planName: input.planName,
    ruleName: input.rule.name,
    exclusionReason: input.reason,
    errorMessage: EXCLUSION_REASON_LABELS[input.reason],
    dryRun: true,
  })
}

function currentDispatchKind(
  rule: MemberExpirySmsRule,
  expiryDate: string,
  settings: MemberExpirySmsSettings,
  now: Date,
): DispatchKind | null {
  const sendDate = resolveSendDate(expiryDate, {
    offsetKind: rule.offset_kind,
    offsetDays: rule.offset_days,
  })
  if (!sendDate) return null
  return resolveDispatchKind({
    now,
    sendDate,
    sendHour: rule.send_hour,
    sendMinute: rule.send_minute,
    catchUpGraceMinutes: settings.catch_up_grace_minutes,
    withinQuietHours: isWithinQuietHoursWindow(
      now,
      sendWindowFromSettings(settings),
    ),
  })
}

function automaticSendAllowed(
  settings: MemberExpirySmsSettings,
  now: Date,
): boolean {
  return (
    settings.enabled &&
    isWithinQuietHoursWindow(now, sendWindowFromSettings(settings))
  )
}

async function sendClaimedRow(input: {
  claimed: MemberExpirySmsSend
  rule: MemberExpirySmsRule
  settings: MemberExpirySmsSettings
  now: Date
  dispatchKind: DispatchKind
  enforceQuietHours: boolean
}): Promise<"sent" | "failed" | "unknown" | "excluded" | "skipped"> {
  const latestSettings = getMemberExpirySmsSettings()
  const settings = {
    ...latestSettings,
    enabled: input.enforceQuietHours ? latestSettings.enabled : true,
  }

  if (
    input.enforceQuietHours &&
    !automaticSendAllowed(settings, input.now)
  ) {
    releasePendingMemberExpirySmsSend(input.claimed.id)
    return "skipped"
  }

  const latestRule = getMemberExpirySmsRule(input.rule.id)
  const latest = getExpirySmsMemberSnapshot(input.claimed.member_id)
  const eligibility = evaluateMemberEligibility({
    member: latest,
    ruleEnabled: latestRule?.enabled ?? false,
    featureEnabled: settings.enabled,
    afterExpiryRule: isAfterExpiryRule({
      offsetKind: latestRule?.offset_kind ?? input.rule.offset_kind,
    }),
    targetAllPlans: latestRule?.target_all_plans ?? input.rule.target_all_plans,
    planTypeIds: latestRule?.plan_type_ids ?? input.rule.plan_type_ids,
    expectedExpiry: input.claimed.expiry_date,
  })

  if (!eligibility.ok || !latest) {
    const reason = eligibility.ok ? "deleted" : eligibility.reason
    updateMemberExpirySmsSend(input.claimed.id, {
      status: "excluded",
      exclusionReason: reason,
      errorMessage: EXCLUSION_REASON_LABELS[reason],
    })
    insertMemberExpirySmsLog({
      sendId: input.claimed.id,
      memberId: input.claimed.member_id,
      expiryDate: input.claimed.expiry_date,
      ruleId: input.rule.id,
      status: "excluded",
      phone: latest?.phone ?? input.claimed.phone,
      memberName: latest?.name ?? input.claimed.member_name,
      planName: latest?.plan_name ?? input.claimed.plan_name,
      ruleName: input.rule.name,
      exclusionReason: reason,
      errorMessage: EXCLUSION_REASON_LABELS[reason],
    })
    return "excluded"
  }

  const activeRule = latestRule ?? input.rule
  const template = resolveRuleTemplate(
    activeRule.message_template,
    getPlanMessageTemplate(latest.plan_type_id),
  )

  if (input.dispatchKind === "carry_over") {
    const accuracy = {
      offsetKind: activeRule.offset_kind,
      offsetDays: activeRule.offset_days,
      expiryDate: input.claimed.expiry_date,
      today: getKstDateTime(input.now).date,
      template,
    }
    if (!isCarryOverMessageAccurate(accuracy)) {
      const message = carryOverBlockReason(accuracy)
      updateMemberExpirySmsSend(input.claimed.id, {
        status: "excluded",
        exclusionReason: "carry_over_blocked",
        errorMessage: message,
      })
      insertMemberExpirySmsLog({
        sendId: input.claimed.id,
        memberId: latest.id,
        expiryDate: input.claimed.expiry_date,
        ruleId: activeRule.id,
        status: "excluded",
        phone: latest.phone,
        memberName: latest.name,
        planName: latest.plan_name,
        ruleName: activeRule.name,
        exclusionReason: "carry_over_blocked",
        errorMessage: message,
      })
      return "excluded"
    }
  }

  const rendered = renderExpirySmsTemplate(
    template,
    buildTemplateValues({
      member: latest,
      settings,
      now: input.now,
    }),
  )

  if (!rendered.ok) {
    const message = `필수 치환 값 누락: ${rendered.missing.join(", ")}`
    updateMemberExpirySmsSend(input.claimed.id, {
      status: "failed",
      exclusionReason: "missing_template_value",
      errorCode: "missing_template_value",
      errorMessage: message,
    })
    insertMemberExpirySmsLog({
      sendId: input.claimed.id,
      memberId: latest.id,
      expiryDate: input.claimed.expiry_date,
      ruleId: input.rule.id,
      status: "failed",
      phone: latest.phone,
      memberName: latest.name,
      planName: latest.plan_name,
      ruleName: input.rule.name,
      exclusionReason: "missing_template_value",
      errorCode: "missing_template_value",
      errorMessage: message,
    })
    return "failed"
  }

  if (
    input.enforceQuietHours &&
    !automaticSendAllowed(getMemberExpirySmsSettings(), input.now)
  ) {
    releasePendingMemberExpirySmsSend(input.claimed.id)
    return "skipped"
  }

  const phone = normalizeStoreSmsPhone(latest.phone) ?? latest.phone ?? ""
  const result = await sendExpirySms({
    to: phone,
    message: rendered.message,
    title: activeRule.name,
  })
  const outcome = classifyStoreSmsSendResult(result)

  updateMemberExpirySmsSend(input.claimed.id, {
    status: outcome.status,
    messageBody: rendered.message,
    messageType: rendered.messageType,
    errorCode: outcome.status === "sent" ? null : outcome.errorCode,
    errorMessage: outcome.status === "sent" ? null : outcome.errorMessage,
    providerMessageId: result.messageId,
    dryRun: result.dryRun,
    phone,
  })
  insertMemberExpirySmsLog({
    sendId: input.claimed.id,
    memberId: latest.id,
    expiryDate: input.claimed.expiry_date,
    ruleId: input.rule.id,
    status: outcome.status,
    phone,
    memberName: latest.name,
    planName: latest.plan_name,
      ruleName: activeRule.name,
      messageBody: rendered.message,
    messageType: rendered.messageType,
    errorCode: outcome.status === "sent" ? null : outcome.errorCode,
    errorMessage: outcome.status === "sent" ? null : outcome.errorMessage,
    providerMessageId: result.messageId,
    dryRun: result.dryRun,
  })
  return outcome.status
}

async function processMemberRule(input: {
  memberId: number
  rule: MemberExpirySmsRule
  settings: MemberExpirySmsSettings
  now: Date
  summary: DispatchSummary
}): Promise<void> {
  const member = getExpirySmsMemberSnapshot(input.memberId)
  const expiry = parseIsoDate(member?.expires_at ?? null)
  if (!member || !expiry) {
    input.summary.skipped += 1
    return
  }

  if (!ruleAppliesToPlan(input.rule, member.plan_type_id)) {
    input.summary.skipped += 1
    return
  }

  const dispatchKind = currentDispatchKind(
    input.rule,
    expiry,
    input.settings,
    input.now,
  )
  if (!dispatchKind) {
    input.summary.skipped += 1
    return
  }

  const eligibility = evaluateMemberEligibility({
    member,
    ruleEnabled: input.rule.enabled,
    featureEnabled: input.settings.enabled,
    afterExpiryRule: isAfterExpiryRule({ offsetKind: input.rule.offset_kind }),
    targetAllPlans: input.rule.target_all_plans,
    planTypeIds: input.rule.plan_type_ids,
    expectedExpiry: expiry,
  })

  if (!eligibility.ok) {
    logExclusion({
      memberId: member.id,
      expiryDate: expiry,
      rule: input.rule,
      memberName: member.name,
      planName: member.plan_name,
      phone: member.phone,
      reason: eligibility.reason,
    })
    input.summary.excluded += 1
    input.summary.processed += 1
    return
  }

  const claimed = claimMemberExpirySmsSend({
    memberId: member.id,
    expiryDate: expiry,
    ruleId: input.rule.id,
    phone: member.phone,
    memberName: member.name,
    planName: member.plan_name,
    ruleName: input.rule.name,
  })

  if (!claimed) {
    input.summary.skipped += 1
    return
  }

  const status = await sendClaimedRow({
    claimed,
    rule: input.rule,
    settings: input.settings,
    now: input.now,
    dispatchKind,
    enforceQuietHours: true,
  })
  if (status === "skipped") {
    input.summary.skipped += 1
    return
  }
  input.summary.processed += 1
  input.summary[status] += 1
}

async function runDispatch(now: Date): Promise<DispatchSummary> {
  const summary = emptySummary()
  markStalePendingUnknown(now)

  const settings = getMemberExpirySmsSettings()
  if (!settings.enabled) return summary
  if (!isWithinQuietHoursWindow(now, sendWindowFromSettings(settings))) {
    return summary
  }

  const rules = listMemberExpirySmsRules().filter((rule) => rule.enabled)
  const members = listExpirySmsMemberSnapshots()

  for (const rule of rules) {
    for (const member of members) {
      await processMemberRule({
        memberId: member.id,
        rule,
        settings,
        now,
        summary,
      })
    }
  }

  return summary
}

export async function dispatchDueMemberExpirySms(
  now: Date = new Date(),
): Promise<DispatchSummary> {
  return runDispatch(now)
}

export async function resendMemberExpirySms(input: {
  sendId: number
  confirmed: boolean
  now?: Date
}): Promise<MemberExpirySmsSend> {
  if (!input.confirmed) {
    throw new Error("재발송은 관리자 확인 후에만 가능합니다.")
  }

  const current = getMemberExpirySmsSend(input.sendId)
  if (!current) throw new Error("발송 기록을 찾을 수 없습니다.")
  if (current.status !== "failed" && current.status !== "unknown") {
    throw new Error("실패 또는 확인 필요 건만 재발송할 수 있습니다.")
  }

  const settings = getMemberExpirySmsSettings()
  const now = input.now ?? new Date()
  if (!isWithinQuietHoursWindow(now, sendWindowFromSettings(settings))) {
    throw new Error("자동문자 발송 허용 시간 밖에서는 재발송할 수 없습니다.")
  }

  const claimed = reclaimFailedOrUnknownSend(current.id)
  if (!claimed) {
    throw new Error("재발송 잠금에 실패했습니다.")
  }

  const rule = getMemberExpirySmsRule(current.rule_id)
  if (!rule) throw new Error("발송 규칙을 찾을 수 없습니다.")

  const pending = getMemberExpirySmsSend(current.id)
  if (!pending) throw new Error("발송 기록을 찾을 수 없습니다.")

  await sendClaimedRow({
    claimed: pending,
    rule,
    settings: { ...settings, enabled: true },
    now,
    dispatchKind: "same_day",
    enforceQuietHours: false,
  })

  const updated = getMemberExpirySmsSend(current.id)
  if (!updated) throw new Error("재발송 후 조회에 실패했습니다.")
  return updated
}

