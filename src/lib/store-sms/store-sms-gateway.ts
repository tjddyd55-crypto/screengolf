import {
  sendStoreSmsViaAligo,
  summarizeAligoRequest,
} from "@/lib/store-sms/store-sms-aligo"
import {
  buildEc2GatewayPayload,
  parseEc2GatewayBody,
  postEc2Gateway,
  summarizeEc2GatewayRequest,
} from "@/lib/store-sms/store-sms-ec2-gateway"
import {
  getStoreSmsEnv,
  isStoreSmsLiveSendAllowed,
  resolveStoreSmsProviderKind,
  validateStoreSmsLiveConfig,
  type StoreSmsEnv,
  type StoreSmsProviderKind,
} from "@/lib/store-sms/store-sms-env"

export type StoreSmsSendInput = {
  to: string
  message: string
  title?: string | null
  campaignId?: number
  recipientId?: number
}

export type StoreSmsSendResult = {
  success: boolean
  provider: string
  dryRun: boolean
  messageId: string | null
  errorCode: string | null
  errorMessage: string | null
  requestSummary: Record<string, unknown>
  responseSummary: Record<string, unknown> | null
}

const NON_RETRYABLE = new Set([
  "gateway_auth_error",
  "invalid_api_key",
  "invalid_receiver",
  "sender_not_registered",
])

const EC2_RETRY_DELAY_MS = 400

function resolveLoggedProvider(env: StoreSmsEnv): string {
  return resolveStoreSmsProviderKind(env.provider) ?? (env.provider || "ec2-aligo")
}

function summarizeRequest(
  input: StoreSmsSendInput,
  env: StoreSmsEnv,
  provider: string,
): Record<string, unknown> {
  if (provider === "aligo") {
    return {
      ...summarizeAligoRequest(input, env),
      request_id:
        input.campaignId != null && input.recipientId != null
          ? `store-sms-${input.campaignId}-${input.recipientId}`
          : null,
    }
  }

  return summarizeEc2GatewayRequest(buildEc2GatewayPayload(input, env))
}

function dryRunResult(
  env: StoreSmsEnv,
  provider: string,
  requestSummary: Record<string, unknown>,
): StoreSmsSendResult {
  return {
    success: true,
    provider,
    dryRun: true,
    messageId: `dry-run-${Date.now()}`,
    errorCode: null,
    errorMessage: null,
    requestSummary,
    responseSummary: {
      dryRun: true,
      enabled: env.enabled,
      reason: env.enabled ? "STORE_SMS_DRY_RUN" : "STORE_SMS_ENABLED=false",
    },
  }
}

function failedResult(
  provider: string,
  requestSummary: Record<string, unknown>,
  errorCode: string,
  errorMessage: string,
  responseSummary: Record<string, unknown>,
): StoreSmsSendResult {
  return {
    success: false,
    provider,
    dryRun: false,
    messageId: null,
    errorCode,
    errorMessage,
    requestSummary,
    responseSummary,
  }
}

async function sendViaEc2Gateway(
  input: StoreSmsSendInput,
  env: StoreSmsEnv,
  requestSummary: Record<string, unknown>,
): Promise<StoreSmsSendResult> {
  const payload = buildEc2GatewayPayload(input, env)
  let attempt = await postEc2Gateway(env, payload)
  let parsed = parseEc2GatewayBody(attempt.json, attempt)

  if (
    !parsed.success &&
    parsed.errorCode &&
    !NON_RETRYABLE.has(parsed.errorCode) &&
    (attempt.networkError || parsed.errorCode === "network_error")
  ) {
    await new Promise((resolve) => setTimeout(resolve, EC2_RETRY_DELAY_MS))
    attempt = await postEc2Gateway(env, payload)
    parsed = parseEc2GatewayBody(attempt.json, attempt)
  }

  return {
    success: parsed.success,
    provider: "ec2-aligo",
    dryRun: false,
    messageId: parsed.messageId,
    errorCode: parsed.errorCode,
    errorMessage: parsed.errorMessage,
    requestSummary,
    responseSummary: parsed.responseSummary,
  }
}

async function sendViaDirectAligo(
  input: StoreSmsSendInput,
  env: StoreSmsEnv,
  requestSummary: Record<string, unknown>,
): Promise<StoreSmsSendResult> {
  // 알리고는 타임아웃 이후에도 접수가 끝났을 수 있어 자동 재시도하지 않는다.
  const parsed = await sendStoreSmsViaAligo(input, env)
  return {
    success: parsed.success,
    provider: "aligo",
    dryRun: false,
    messageId: parsed.messageId,
    errorCode: parsed.errorCode,
    errorMessage: parsed.errorMessage,
    requestSummary,
    responseSummary: parsed.responseSummary,
  }
}

export async function sendStoreSms(
  input: StoreSmsSendInput,
): Promise<StoreSmsSendResult> {
  const env = getStoreSmsEnv()
  const provider = resolveLoggedProvider(env)
  const requestSummary = summarizeRequest(input, env, provider)

  if (!isStoreSmsLiveSendAllowed(env)) {
    return dryRunResult(env, provider, requestSummary)
  }

  const config = validateStoreSmsLiveConfig(env)
  if (!config.ok) {
    return failedResult(
      provider,
      requestSummary,
      config.errorCode,
      config.errorMessage,
      {
        configured: false,
        missing: config.missing,
      },
    )
  }

  return dispatchLiveSend(config.provider, input, env, requestSummary)
}

async function dispatchLiveSend(
  provider: StoreSmsProviderKind,
  input: StoreSmsSendInput,
  env: StoreSmsEnv,
  requestSummary: Record<string, unknown>,
): Promise<StoreSmsSendResult> {
  if (provider === "aligo") {
    return sendViaDirectAligo(input, env, requestSummary)
  }
  return sendViaEc2Gateway(input, env, requestSummary)
}
