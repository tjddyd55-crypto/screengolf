import { isTestSmsMode } from "@/lib/env";
import { resolveMessageType } from "@/lib/store-sms/store-sms-message";
import { resolveAligoCredentials, type AligoCredentials } from "@/server/sms/credentials";
import {
  AUTH_SMS_ERROR,
  isTimeoutError,
  mapAligoResult,
  userMessageForAuthSms,
} from "@/server/sms/errors";
import { readGatewayConfig, resolveAuthSmsTransport } from "@/server/sms/flags";

export const SMS_PUBLIC_DELAY_MESSAGE = "일시적으로 인증이 지연되고 있습니다. 잠시 후 다시 시도해주세요.";
export const ALIGO_SEND_URL = "https://apis.aligo.in/send/";
export const ALIGO_REMAIN_URL = "https://apis.aligo.in/remain/";

type EnvLike = Record<string, string | undefined>;
type FetchLike = typeof fetch;

export type SmsDispatchResult =
  | { ok: true; provider: string; providerMessageId: string; testMode: boolean }
  | { ok: false; message: string; errorCode: string };

export { resolveAligoCredentials };
export type { AligoCredentials };

export function isAligoTestModeOn(env: EnvLike = process.env): boolean {
  const raw = String(env.ALIGO_TEST_MODE ?? "Y").trim();
  const effective = raw === "" ? "Y" : raw;
  return ["Y", "TRUE", "T", "1", "YES", "ON"].includes(effective.toUpperCase());
}

export function smsSendTimeoutMs(env: EnvLike = process.env): number {
  const value = Number(env.SMS_SEND_TIMEOUT_MS ?? 5000);
  if (!Number.isFinite(value) || value < 3000) return 5000;
  return Math.min(value, 8000);
}

export function authSmsProvider(env: EnvLike = process.env): string {
  return resolveAuthSmsTransport(env);
}

export function verificationMessage(code: string): string {
  return `[일산 가자 24시 스크린 골프]\n인증번호는 [${code}]입니다.\n3분 이내에 입력해주세요.`;
}

export function evaluateAligoAcceptance(body: unknown): {
  accepted: boolean;
  providerMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
} {
  const root = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const resultCode = Number(root.result_code);
  const successCount = Number(root.success_cnt ?? 0);
  const providerMessageId = String(root.msg_id ?? "").trim();
  const message = String(root.message ?? "").trim();
  if (Number.isFinite(resultCode) && resultCode > 0 && successCount > 0 && providerMessageId) {
    return { accepted: true, providerMessageId };
  }
  return {
    accepted: false,
    errorCode: mapAligoResult(Number.isFinite(resultCode) ? resultCode : null, message),
    errorMessage: message || "aligo_reject",
  };
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length < 4 ? "***" : `***${digits.slice(-4)}`;
}

function fail(errorCode: string): SmsDispatchResult {
  return { ok: false, message: userMessageForAuthSms(errorCode), errorCode };
}

function logFailure(errorCode: string, phone: string, extra?: Record<string, string>): void {
  console.error("[sms]", errorCode, { to: maskPhone(phone), ...extra });
}

async function postForm(url: string, body: string, fetchImpl: FetchLike, timeoutMs: number): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  return response.json().catch(() => ({}));
}

async function sendDirectAligo(input: {
  phone: string;
  message: string;
  fetchImpl: FetchLike;
  env: EnvLike;
}): Promise<SmsDispatchResult> {
  const credentials = resolveAligoCredentials(input.env);
  if (!credentials.userIdConfigured || !credentials.apiKeyConfigured) {
    logFailure(AUTH_SMS_ERROR.credentialsMissing, input.phone);
    return fail(AUTH_SMS_ERROR.credentialsMissing);
  }
  if (!credentials.senderConfigured) {
    logFailure(AUTH_SMS_ERROR.senderMissing, input.phone);
    return fail(AUTH_SMS_ERROR.senderMissing);
  }

  const params = new URLSearchParams();
  params.set("key", credentials.apiKey);
  params.set("user_id", credentials.userId);
  params.set("sender", credentials.sender);
  params.set("receiver", input.phone);
  params.set("msg", input.message);
  params.set("msg_type", resolveMessageType(input.message));
  params.set("testmode_yn", isAligoTestModeOn(input.env) ? "Y" : "N");
  if (resolveMessageType(input.message) === "LMS") {
    params.set("title", "인증번호");
  }

  const data = await postForm(ALIGO_SEND_URL, params.toString(), input.fetchImpl, smsSendTimeoutMs(input.env));
  const evaluation = evaluateAligoAcceptance(data);
  if (!evaluation.accepted || !evaluation.providerMessageId) {
    const errorCode = evaluation.errorCode ?? AUTH_SMS_ERROR.sendFailed;
    logFailure(errorCode, input.phone, { resultCode: String((data as { result_code?: unknown }).result_code ?? "") });
    return fail(errorCode);
  }
  const testMode = isAligoTestModeOn(input.env);
  console.info("[sms]", testMode ? AUTH_SMS_ERROR.testMode : "send_ok", { provider: "aligo", testMode });
  return { ok: true, provider: "aligo", providerMessageId: evaluation.providerMessageId, testMode };
}

async function sendViaExplicitGateway(input: {
  phone: string;
  message: string;
  fetchImpl: FetchLike;
  env: EnvLike;
}): Promise<SmsDispatchResult> {
  const credentials = resolveAligoCredentials(input.env);
  const gateway = readGatewayConfig(input.env);
  if (!credentials.ready) {
    logFailure(AUTH_SMS_ERROR.credentialsMissing, input.phone);
    return fail(AUTH_SMS_ERROR.credentialsMissing);
  }
  if (!gateway.ready) {
    logFailure(AUTH_SMS_ERROR.gatewayUnreachable, input.phone);
    return fail(AUTH_SMS_ERROR.gatewayUnreachable);
  }

  const payload = {
    provider: "aligo",
    user_id: credentials.userId,
    api_key: credentials.apiKey,
    sender: credentials.sender,
    receiver: input.phone,
    message: input.message,
    message_type: resolveMessageType(input.message),
    scheduled_at: null,
    testmode_yn: isAligoTestModeOn(input.env) ? "Y" : "N",
    request_id: "auth-sms",
  };

  const response = await input.fetchImpl(`${gateway.url}/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${gateway.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(smsSendTimeoutMs(input.env)),
  });
  if (response.status === 401) {
    logFailure(AUTH_SMS_ERROR.gatewayAuthFailed, input.phone);
    return fail(AUTH_SMS_ERROR.gatewayAuthFailed);
  }
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || body.success !== true) {
    const mapped = mapAligoResult(Number(body?.result_code ?? body?.errorCode), String(body?.errorMessage ?? body?.message ?? ""));
    logFailure(mapped, input.phone);
    return fail(mapped);
  }
  const messageId = String(body.providerMessageId ?? body.provider_message_id ?? "").trim();
  if (!messageId) return fail(AUTH_SMS_ERROR.sendFailed);
  const testMode = isAligoTestModeOn(input.env) || body.testMode === true || body.test_mode === true;
  return { ok: true, provider: "gateway", providerMessageId: messageId, testMode };
}

function classifyThrown(error: unknown, transport: string): string {
  if (isTimeoutError(error)) return AUTH_SMS_ERROR.sendTimeout;
  if (transport === "gateway") return AUTH_SMS_ERROR.gatewayUnreachable;
  return AUTH_SMS_ERROR.networkError;
}

export async function dispatchAuthSms(input: {
  phone: string;
  code: string;
  purpose: string;
  message?: string;
  fetchImpl?: FetchLike;
  env?: EnvLike;
}): Promise<SmsDispatchResult> {
  const env = input.env ?? process.env;
  if (isTestSmsMode(env)) {
    return { ok: true, provider: "local-test", providerMessageId: "local-test", testMode: true };
  }
  const transport = resolveAuthSmsTransport(env);
  if (transport === "unsupported") {
    logFailure(AUTH_SMS_ERROR.unsupportedProvider, input.phone);
    return fail(AUTH_SMS_ERROR.unsupportedProvider);
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const message = input.message ?? verificationMessage(input.code);
  try {
    if (transport === "gateway") {
      return await sendViaExplicitGateway({ phone: input.phone, message, fetchImpl, env });
    }
    return await sendDirectAligo({ phone: input.phone, message, fetchImpl, env });
  } catch (error) {
    const errorCode = classifyThrown(error, transport);
    logFailure(errorCode, input.phone);
    return fail(errorCode);
  }
}
