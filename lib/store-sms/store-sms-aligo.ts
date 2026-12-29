import { estimateSmsByteLength, resolveMessageType } from "@/lib/store-sms/store-sms-message"
import type { StoreSmsEnv } from "@/lib/store-sms/store-sms-env"
import { postStoreSmsRequest } from "@/lib/store-sms/store-sms-http"

export const ALIGO_SEND_URL = "https://apis.aligo.in/send/"

const LMS_TITLE_MAX_BYTES = 40
const RESPONSE_TEXT_PREVIEW_LIMIT = 180

export type AligoSendInput = {
  to: string
  message: string
  title?: string | null
}

export type AligoParsedSendResult = {
  success: boolean
  messageId: string | null
  errorCode: string | null
  errorMessage: string | null
  responseSummary: Record<string, unknown>
}

function digitsOnly(phone: string): string {
  return phone.replace(/\D/g, "")
}

export function truncateAligoLmsTitle(title: string): string {
  const source = title.trim()
  if (!source) return "안내"

  let bytes = 0
  let truncated = ""
  for (const ch of source) {
    const nextBytes = ch.charCodeAt(0) <= 0x7f ? 1 : 2
    if (bytes + nextBytes > LMS_TITLE_MAX_BYTES) break
    bytes += nextBytes
    truncated += ch
  }
  return truncated || "안내"
}

export function resolveAligoLmsTitle(input: AligoSendInput): string {
  const preferred = input.title?.trim() || input.message.trim()
  return truncateAligoLmsTitle(preferred)
}

/** 알리고 send API가 요구하는 form-urlencoded 필드를 만든다. API Key는 호출 측에서만 사용한다. */
export function buildAligoSendForm(
  input: AligoSendInput,
  env: Pick<StoreSmsEnv, "aligoApiKey" | "aligoUserId" | "sender">,
): URLSearchParams {
  const messageType = resolveMessageType(input.message)
  const form = new URLSearchParams()
  form.set("key", env.aligoApiKey)
  form.set("user_id", env.aligoUserId)
  form.set("sender", env.sender)
  form.set("receiver", digitsOnly(input.to))
  form.set("msg", input.message)
  form.set("msg_type", messageType)
  form.set("testmode_yn", "N")
  if (messageType === "LMS") {
    form.set("title", resolveAligoLmsTitle(input))
  }
  return form
}

function readNumericField(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function readMessageId(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  if (typeof value === "string" && value.trim() !== "") return value.trim()
  return null
}

function previewBodyText(bodyText: string | null): string | null {
  if (!bodyText) return null
  const compact = bodyText.replace(/\s+/g, " ").trim()
  if (!compact) return null
  return compact.slice(0, RESPONSE_TEXT_PREVIEW_LIMIT)
}

function mapAligoErrorCode(resultCode: number, message: string): string {
  if (resultCode === -101 && /(?:^|[.\s-])IP\b/i.test(message)) {
    return "ip_not_allowed"
  }
  if (resultCode === -101 || resultCode === -102) return "invalid_api_key"
  if (resultCode === -103) return "sender_not_registered"
  if (resultCode === -109 || resultCode === -201) return "insufficient_balance"
  return `aligo_${resultCode}`
}

function aligoFailureMessage(message: string, resultCode: number | null): string {
  if (message) return message
  if (resultCode != null) return `알리고 발송에 실패했습니다. (result_code=${resultCode})`
  return "알리고 발송에 실패했습니다."
}

function aligoNetworkErrorResult(): AligoParsedSendResult {
  return {
    success: false,
    messageId: null,
    errorCode: "network_error",
    errorMessage: "알리고 네트워크 오류가 발생했습니다.",
    responseSummary: { network_error: true },
  }
}

function aligoUnreadableBodyResult(
  httpStatus: number,
  bodyText: string | null,
): AligoParsedSendResult {
  return {
    success: false,
    messageId: null,
    errorCode: "provider_error",
    errorMessage: "알리고 응답을 해석하지 못했습니다.",
    responseSummary: {
      httpStatus,
      bodyPreview: previewBodyText(bodyText),
    },
  }
}

function readAligoSendFields(body: Record<string, unknown>) {
  return {
    resultCode: readNumericField(body.result_code),
    message: String(body.message ?? "").trim(),
    messageId: readMessageId(body.msg_id),
    successCount: readNumericField(body.success_cnt),
    errorCount: readNumericField(body.error_cnt),
    msgType: body.msg_type ?? null,
  }
}

function isAligoSendSuccess(fields: ReturnType<typeof readAligoSendFields>): boolean {
  const accepted = fields.resultCode === 1
  const delivered = fields.successCount == null || fields.successCount >= 1
  const noRecipientError = fields.errorCount == null || fields.errorCount === 0
  return accepted && delivered && noRecipientError
}

function aligoSuccessResult(
  httpStatus: number,
  fields: ReturnType<typeof readAligoSendFields>,
): AligoParsedSendResult {
  return {
    success: true,
    messageId: fields.messageId,
    errorCode: null,
    errorMessage: null,
    responseSummary: {
      httpStatus,
      result_code: fields.resultCode,
      message: fields.message || null,
      msg_id: fields.messageId,
      success_cnt: fields.successCount,
      error_cnt: fields.errorCount,
      msg_type: fields.msgType,
    },
  }
}

function aligoFailureResult(
  httpStatus: number,
  fields: ReturnType<typeof readAligoSendFields>,
): AligoParsedSendResult {
  const errorCode =
    fields.resultCode == null
      ? "provider_error"
      : mapAligoErrorCode(fields.resultCode, fields.message)

  return {
    success: false,
    messageId: null,
    errorCode,
    errorMessage: aligoFailureMessage(fields.message, fields.resultCode),
    responseSummary: {
      httpStatus,
      result_code: fields.resultCode,
      message: fields.message || null,
      success_cnt: fields.successCount,
      error_cnt: fields.errorCount,
    },
  }
}

export function parseAligoSendResponse(input: {
  httpStatus: number
  body: Record<string, unknown> | null
  bodyText: string | null
  networkError: boolean
}): AligoParsedSendResult {
  if (input.networkError) return aligoNetworkErrorResult()
  if (!input.body) return aligoUnreadableBodyResult(input.httpStatus, input.bodyText)

  const fields = readAligoSendFields(input.body)
  if (isAligoSendSuccess(fields)) return aligoSuccessResult(input.httpStatus, fields)
  return aligoFailureResult(input.httpStatus, fields)
}

export async function sendStoreSmsViaAligo(
  input: AligoSendInput,
  env: StoreSmsEnv,
): Promise<AligoParsedSendResult> {
  const form = buildAligoSendForm(input, env)
  const attempt = await postStoreSmsRequest(
    ALIGO_SEND_URL,
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    },
    env.gatewayTimeoutMs,
  )

  return parseAligoSendResponse({
    httpStatus: attempt.httpStatus,
    body: attempt.json,
    bodyText: attempt.bodyText,
    networkError: attempt.networkError,
  })
}

export function summarizeAligoRequest(input: AligoSendInput, env: StoreSmsEnv) {
  const messageType = resolveMessageType(input.message)
  return {
    provider: "aligo",
    sender: env.sender,
    receiverMasked: maskPhone(input.to),
    messageType,
    messageBytesApprox: estimateSmsByteLength(input.message),
    title: messageType === "LMS" ? resolveAligoLmsTitle(input) : null,
    testmode_yn: "N",
  }
}

function maskPhone(phone: string): string {
  const digits = digitsOnly(phone)
  if (digits.length < 7) return "***"
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`
}
