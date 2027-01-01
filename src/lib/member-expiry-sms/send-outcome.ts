import type { StoreSmsSendResult } from "@/lib/store-sms/store-sms-gateway"

const AMBIGUOUS_ERROR_CODES = new Set([
  "network_error",
  "provider_error",
])

export type ClassifiedSendOutcome =
  | { status: "sent"; errorCode: null; errorMessage: null }
  | { status: "failed"; errorCode: string; errorMessage: string }
  | { status: "unknown"; errorCode: string; errorMessage: string }

export function classifyStoreSmsSendResult(
  result: StoreSmsSendResult,
): ClassifiedSendOutcome {
  if (result.success) {
    return { status: "sent", errorCode: null, errorMessage: null }
  }

  const errorCode = result.errorCode ?? "provider_error"
  const errorMessage =
    result.errorMessage ?? "문자 발송 결과를 확인하지 못했습니다."

  if (AMBIGUOUS_ERROR_CODES.has(errorCode)) {
    return {
      status: "unknown",
      errorCode,
      errorMessage: `${errorMessage} 자동 재발송하지 않습니다. 관리자 확인이 필요합니다.`,
    }
  }

  return { status: "failed", errorCode, errorMessage }
}
