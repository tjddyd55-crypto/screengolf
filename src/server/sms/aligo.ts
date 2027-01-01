import { isTestSmsMode } from "@/lib/env";

export const SMS_PUBLIC_DELAY_MESSAGE = "일시적으로 인증이 지연되고 있습니다. 잠시 후 다시 시도해주세요.";
const ALIGO_SEND_URL = "https://apis.aligo.in/send/";
const RETRY_DELAY_MS = 400;

export type AligoCredentials = { userId: string; apiKey: string; sender: string; ready: boolean };

type EnvLike = Record<string, string | undefined>;

export function resolveAligoCredentials(env: EnvLike = process.env): AligoCredentials {
  const userId = String(env.ALIGO_USER_ID ?? "").trim();
  const apiKey = String(env.ALIGO_API_KEY ?? "").trim();
  const sender = String(env.ALIGO_SENDER ?? "").replace(/\D/g, "");
  return { userId, apiKey, sender, ready: Boolean(userId && apiKey && sender) };
}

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
  const raw = String(env.AUTH_SMS_PROVIDER ?? "").trim().toLowerCase();
  return raw || "aligo";
}

export function verificationMessage(code: string): string {
  return `[인증번호] ${code} (3분 이내 입력해주세요)`;
}

export type SmsDispatchResult =
  | { ok: true; provider: string; providerMessageId: string; testMode: boolean }
  | { ok: false; message: string; errorCode?: string };

type FetchLike = typeof fetch;

export function evaluateAligoAcceptance(body: unknown): { accepted: boolean; providerMessageId?: string; errorCode?: string; errorMessage?: string } {
  const root = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const resultCode = Number(root.result_code);
  const successCount = Number(root.success_cnt ?? 0);
  const providerMessageId = String(root.msg_id ?? "").trim();
  if (Number.isFinite(resultCode) && resultCode > 0 && successCount > 0 && providerMessageId) {
    return { accepted: true, providerMessageId };
  }
  return {
    accepted: false,
    errorCode: String(root.result_code ?? ""),
    errorMessage: String(root.message ?? "").trim() || "aligo_reject",
  };
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length < 4 ? "***" : `***${digits.slice(-4)}`;
}

async function postAligo(input: { phone: string; message: string; fetchImpl: FetchLike; env: EnvLike }): Promise<SmsDispatchResult> {
  const credentials = resolveAligoCredentials(input.env);
  if (!credentials.ready) {
    console.error("[sms] aligo_credentials_missing");
    return { ok: false, message: SMS_PUBLIC_DELAY_MESSAGE, errorCode: "aligo_unconfigured" };
  }
  const params = new URLSearchParams();
  params.set("key", credentials.apiKey);
  params.set("user_id", credentials.userId);
  params.set("sender", credentials.sender);
  params.set("receiver", input.phone);
  params.set("msg", input.message);
  params.set("testmode_yn", isAligoTestModeOn(input.env) ? "Y" : "N");
  const response = await input.fetchImpl(ALIGO_SEND_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: params.toString(),
    signal: AbortSignal.timeout(smsSendTimeoutMs(input.env)),
  });
  const data = await response.json().catch(() => ({}));
  const evaluation = evaluateAligoAcceptance(data);
  if (!evaluation.accepted || !evaluation.providerMessageId) {
    console.error("[sms] aligo_reject", { to: maskPhone(input.phone), resultCode: evaluation.errorCode });
    return { ok: false, message: SMS_PUBLIC_DELAY_MESSAGE, errorCode: evaluation.errorCode };
  }
  return { ok: true, provider: "aligo", providerMessageId: evaluation.providerMessageId, testMode: isAligoTestModeOn(input.env) };
}

export async function dispatchAuthSms(input: {
  phone: string;
  code: string;
  purpose: string;
  fetchImpl?: FetchLike;
  env?: EnvLike;
}): Promise<SmsDispatchResult> {
  const env = input.env ?? process.env;
  if (isTestSmsMode(env)) {
    return { ok: true, provider: "local-test", providerMessageId: "local-test", testMode: true };
  }
  if (authSmsProvider(env) !== "aligo") {
    console.error("[sms] unsupported_provider", authSmsProvider(env));
    return { ok: false, message: SMS_PUBLIC_DELAY_MESSAGE, errorCode: "unsupported_provider" };
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const message = verificationMessage(input.code);
  try {
    const first = await postAligo({ phone: input.phone, message, fetchImpl, env });
    if (first.ok) return first;
  } catch (error) {
    console.error("[sms] aligo_network", error instanceof Error ? error.message : "error");
  }
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  try {
    return await postAligo({ phone: input.phone, message, fetchImpl, env });
  } catch (error) {
    console.error("[sms] aligo_network_retry", error instanceof Error ? error.message : "error");
    return { ok: false, message: SMS_PUBLIC_DELAY_MESSAGE, errorCode: "aligo_network" };
  }
}

export { ALIGO_SEND_URL };
