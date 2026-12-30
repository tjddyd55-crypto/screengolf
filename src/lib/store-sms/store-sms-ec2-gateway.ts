import type { StoreSmsEnv } from "@/lib/store-sms/store-sms-env"
import { postStoreSmsRequest } from "@/lib/store-sms/store-sms-http"
import { resolveMessageType } from "@/lib/store-sms/store-sms-message"

export type Ec2GatewaySendInput = {
  to: string
  message: string
  campaignId?: number
  recipientId?: number
}

export type Ec2GatewayPayload = {
  provider: "aligo"
  user_id: string
  api_key: string
  sender: string
  receiver: string
  message: string
  message_type: "SMS" | "LMS"
  scheduled_at: null
  testmode_yn: "Y" | "N"
  request_id?: string
}

export type Ec2GatewayParsedResult = {
  success: boolean
  messageId: string | null
  errorCode: string | null
  errorMessage: string | null
  responseSummary: Record<string, unknown>
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  if (digits.length < 7) return "***"
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`
}

export function buildEc2GatewayPayload(
  input: Ec2GatewaySendInput,
  env: StoreSmsEnv,
): Ec2GatewayPayload {
  return {
    provider: "aligo",
    user_id: env.aligoUserId,
    api_key: env.aligoApiKey,
    sender: env.sender,
    receiver: input.to.replace(/\D/g, ""),
    message: input.message,
    message_type: resolveMessageType(input.message),
    scheduled_at: null,
    testmode_yn: "N",
    request_id:
      input.campaignId != null && input.recipientId != null
        ? `store-sms-${input.campaignId}-${input.recipientId}`
        : undefined,
  }
}

export function summarizeEc2GatewayRequest(payload: Ec2GatewayPayload) {
  return {
    provider: payload.provider,
    sender: payload.sender,
    receiverMasked: maskPhone(payload.receiver),
    messageType: payload.message_type,
    messageBytesApprox: payload.message.length,
    request_id: payload.request_id ?? null,
    testmode_yn: payload.testmode_yn,
  }
}

export function parseEc2GatewayBody(
  body: Record<string, unknown> | null,
  meta: { httpStatus: number; networkError: boolean },
): Ec2GatewayParsedResult {
  if (meta.networkError) {
    return {
      success: false,
      messageId: null,
      errorCode: "network_error",
      errorMessage: "Gateway 네트워크 오류가 발생했습니다.",
      responseSummary: { network_error: true },
    }
  }
  if (meta.httpStatus === 401) {
    return {
      success: false,
      messageId: null,
      errorCode: "gateway_auth_error",
      errorMessage: "Gateway 인증에 실패했습니다.",
      responseSummary: { httpStatus: 401 },
    }
  }
  if (!body) {
    return {
      success: false,
      messageId: null,
      errorCode: "provider_error",
      errorMessage: "Gateway 응답을 해석하지 못했습니다.",
      responseSummary: { httpStatus: meta.httpStatus },
    }
  }

  const success = Boolean(body.success)
  const messageId =
    (body.providerMessageId as string | undefined) ??
    (body.provider_message_id as string | undefined) ??
    null
  if (!success) {
    return {
      success: false,
      messageId: null,
      errorCode: String(body.errorCode ?? body.error_code ?? "provider_error"),
      errorMessage: String(
        body.errorMessage ?? body.error_message ?? "문자 발송에 실패했습니다.",
      ),
      responseSummary: {
        httpStatus: meta.httpStatus,
        errorCode: body.errorCode ?? body.error_code ?? null,
      },
    }
  }

  return {
    success: true,
    messageId: messageId ? String(messageId) : null,
    errorCode: null,
    errorMessage: null,
    responseSummary: {
      httpStatus: meta.httpStatus,
      providerMessageId: messageId,
      testMode: body.testMode === true || body.test_mode === true,
    },
  }
}

export async function postEc2Gateway(
  env: StoreSmsEnv,
  payload: Ec2GatewayPayload,
) {
  return postStoreSmsRequest(
    `${env.gatewayUrl}/send`,
    {
      headers: {
        Authorization: `Bearer ${env.gatewayToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
    env.gatewayTimeoutMs,
  )
}
