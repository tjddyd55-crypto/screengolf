import { resolveAligoCredentials } from "@/server/sms/credentials";
import { ALIGO_REMAIN_URL, smsSendTimeoutMs } from "@/server/sms/aligo";
import { AUTH_SMS_ERROR, isTimeoutError, mapAligoResult } from "@/server/sms/errors";

type EnvLike = Record<string, string | undefined>;
type FetchLike = typeof fetch;

export type RemainResult =
  | { ok: true; smsCount: number; lmsCount: number; mmsCount: number }
  | { ok: false; errorCode: string };

export async function queryAligoRemain(input: {
  env?: EnvLike;
  fetchImpl?: FetchLike;
} = {}): Promise<RemainResult> {
  const env = input.env ?? process.env;
  const credentials = resolveAligoCredentials(env);
  if (!credentials.userIdConfigured || !credentials.apiKeyConfigured) {
    return { ok: false, errorCode: AUTH_SMS_ERROR.credentialsMissing };
  }
  const params = new URLSearchParams();
  params.set("key", credentials.apiKey);
  params.set("user_id", credentials.userId);
  try {
    const response = await (input.fetchImpl ?? fetch)(ALIGO_REMAIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: params.toString(),
      signal: AbortSignal.timeout(smsSendTimeoutMs(env)),
    });
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (Number(body.result_code) !== 1) {
      return { ok: false, errorCode: mapAligoResult(Number(body.result_code), String(body.message ?? "")) };
    }
    return {
      ok: true,
      smsCount: Number(body.SMS_CNT ?? 0),
      lmsCount: Number(body.LMS_CNT ?? 0),
      mmsCount: Number(body.MMS_CNT ?? 0),
    };
  } catch (error) {
    return { ok: false, errorCode: isTimeoutError(error) ? AUTH_SMS_ERROR.sendTimeout : AUTH_SMS_ERROR.networkError };
  }
}
