import {
  getMemberExpirySmsSettings,
  insertMemberExpirySmsLog,
} from "@/lib/db/member-expiry-sms"
import { previewExpirySmsForMember } from "@/lib/member-expiry-sms/preview"
import { classifyStoreSmsSendResult } from "@/lib/member-expiry-sms/send-outcome"
import { sendExpirySms } from "@/lib/member-expiry-sms/sender"
import { isValidKoreanMobilePhone } from "@/lib/store-sms/store-sms-phone"
import { normalizeStoreSmsPhone } from "@/lib/store-sms/store-sms-phone"

export async function sendExpirySmsTest(input: {
  phone: string
  memberId: number
  ruleId: number
  confirmed: boolean
  templateOverride?: string | null
}) {
  if (!input.confirmed) {
    throw new Error("테스트 발송은 확인 후에만 가능합니다.")
  }
  if (!isValidKoreanMobilePhone(input.phone)) {
    throw new Error("테스트 수신 번호가 올바르지 않습니다.")
  }

  const preview = previewExpirySmsForMember({
    memberId: input.memberId,
    ruleId: input.ruleId,
    templateOverride: input.templateOverride,
  })
  if (!preview.rendered.ok) {
    throw new Error(
      `필수 치환 값이 없어 테스트 문자를 보내지 않습니다: ${preview.rendered.missing.join(", ")}`,
    )
  }

  const phone = normalizeStoreSmsPhone(input.phone) ?? input.phone
  const result = await sendExpirySms({
    to: phone,
    message: preview.rendered.message,
    title: "만기 자동문자 테스트",
  })
  const outcome = classifyStoreSmsSendResult(result)
  const settings = getMemberExpirySmsSettings()
  void settings

  insertMemberExpirySmsLog({
    memberId: preview.member.id,
    expiryDate: preview.member.expires_at,
    ruleId: preview.rule.id,
    status: "test",
    phone,
    memberName: preview.member.name,
    planName: preview.member.plan_name,
    ruleName: preview.rule.name,
    messageBody: preview.rendered.message,
    messageType: preview.rendered.messageType,
    errorCode: outcome.status === "sent" ? null : outcome.errorCode,
    errorMessage: outcome.status === "sent" ? null : outcome.errorMessage,
    providerMessageId: result.messageId,
    dryRun: result.dryRun,
  })

  return {
    outcome,
    dryRun: result.dryRun,
    message: preview.rendered.message,
    bytes: preview.rendered.bytes,
    messageType: preview.rendered.messageType,
  }
}
