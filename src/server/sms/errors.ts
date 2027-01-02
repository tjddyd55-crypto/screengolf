export const AUTH_SMS_ERROR = {
  credentialsMissing: "aligo_credentials_missing",
  senderMissing: "sender_missing",
  senderNotRegistered: "sender_not_registered",
  ipNotAllowed: "ip_not_allowed",
  insufficientBalance: "insufficient_balance",
  aligoAuthFailed: "aligo_auth_failed",
  gatewayUnreachable: "gateway_unreachable",
  gatewayAuthFailed: "gateway_auth_failed",
  sendTimeout: "send_timeout",
  networkError: "network_error",
  rateLimited: "send_rate_limited",
  testMode: "test_mode_enabled",
  featureDisabled: "auth_sms_disabled",
  unsupportedProvider: "unsupported_provider",
  sendFailed: "send_failed",
} as const;

export type AuthSmsErrorCode = (typeof AUTH_SMS_ERROR)[keyof typeof AUTH_SMS_ERROR];

const USER_CONTACT_STORE = "지금은 인증 문자를 보낼 수 없습니다. 매장에 문의해 주세요.";
const USER_RETRY_LATER = "인증 문자 발송이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.";

const USER_MESSAGES: Record<string, string> = {
  [AUTH_SMS_ERROR.credentialsMissing]: USER_CONTACT_STORE,
  [AUTH_SMS_ERROR.senderMissing]: USER_CONTACT_STORE,
  [AUTH_SMS_ERROR.senderNotRegistered]: USER_CONTACT_STORE,
  [AUTH_SMS_ERROR.ipNotAllowed]: USER_CONTACT_STORE,
  [AUTH_SMS_ERROR.insufficientBalance]: USER_CONTACT_STORE,
  [AUTH_SMS_ERROR.aligoAuthFailed]: USER_CONTACT_STORE,
  [AUTH_SMS_ERROR.gatewayAuthFailed]: USER_CONTACT_STORE,
  [AUTH_SMS_ERROR.testMode]: "지금은 인증 문자가 테스트 모드라 실제 문자가 발송되지 않습니다. 매장에 문의해 주세요.",
  [AUTH_SMS_ERROR.featureDisabled]: "지금은 인증 문자를 보내지 않습니다. 매장에 문의해 주세요.",
  [AUTH_SMS_ERROR.unsupportedProvider]: USER_CONTACT_STORE,
  [AUTH_SMS_ERROR.gatewayUnreachable]: USER_RETRY_LATER,
  [AUTH_SMS_ERROR.sendTimeout]: USER_RETRY_LATER,
  [AUTH_SMS_ERROR.networkError]: USER_RETRY_LATER,
  [AUTH_SMS_ERROR.rateLimited]: "인증번호 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  [AUTH_SMS_ERROR.sendFailed]: USER_RETRY_LATER,
};

const ADMIN_LABELS: Record<string, string> = {
  [AUTH_SMS_ERROR.credentialsMissing]: "알리고 인증정보 미설정",
  [AUTH_SMS_ERROR.senderMissing]: "발신번호 미설정",
  [AUTH_SMS_ERROR.senderNotRegistered]: "발신번호 미등록",
  [AUTH_SMS_ERROR.ipNotAllowed]: "허용 IP 오류",
  [AUTH_SMS_ERROR.insufficientBalance]: "문자 잔액 부족",
  [AUTH_SMS_ERROR.aligoAuthFailed]: "알리고 API 인증 실패",
  [AUTH_SMS_ERROR.gatewayUnreachable]: "게이트웨이 연결 실패",
  [AUTH_SMS_ERROR.gatewayAuthFailed]: "게이트웨이 인증 실패",
  [AUTH_SMS_ERROR.sendTimeout]: "통신 시간 초과",
  [AUTH_SMS_ERROR.networkError]: "통신 오류",
  [AUTH_SMS_ERROR.rateLimited]: "발송 횟수 제한",
  [AUTH_SMS_ERROR.testMode]: "테스트 모드 활성화",
  [AUTH_SMS_ERROR.featureDisabled]: "인증 문자 비활성화",
  [AUTH_SMS_ERROR.unsupportedProvider]: "지원하지 않는 발송 경로",
  [AUTH_SMS_ERROR.sendFailed]: "실제 발송 실패",
  send_ok: "실제 발송 성공",
};

export function userMessageForAuthSms(errorCode: string | undefined): string {
  if (!errorCode) return USER_RETRY_LATER;
  return USER_MESSAGES[errorCode] ?? USER_RETRY_LATER;
}

export function adminLabelForAuthSms(errorCode: string | null | undefined): string {
  if (!errorCode) return "기록 없음";
  return ADMIN_LABELS[errorCode] ?? "실제 발송 실패";
}

export function mapAligoResult(resultCode: number | null, message: string): AuthSmsErrorCode {
  const text = message.trim();
  if (looksLikeIpRestriction(text)) return AUTH_SMS_ERROR.ipNotAllowed;
  if (resultCode === -103 || /발신번호/.test(text)) return AUTH_SMS_ERROR.senderNotRegistered;
  if (resultCode === -109 || resultCode === -201 || /잔액|포인트|충전/.test(text)) {
    return AUTH_SMS_ERROR.insufficientBalance;
  }
  if (/제한|한도|초과/.test(text) && resultCode !== -101) return AUTH_SMS_ERROR.rateLimited;
  if (resultCode === -101 || resultCode === -102) return AUTH_SMS_ERROR.aligoAuthFailed;
  return AUTH_SMS_ERROR.sendFailed;
}

function looksLikeIpRestriction(message: string): boolean {
  return /(?:^|[^\w])IP(?:[^\w]|$)/i.test(message) || /허용되지 않은 IP|등록되지 않은 IP|IP 인증/.test(message);
}

export function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "TimeoutError" || error.name === "AbortError";
}
