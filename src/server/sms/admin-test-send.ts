import { normalizeKrMobile, validateKrMobileDigits } from "@/lib/phone";
import { dispatchAuthSms, isAligoTestModeOn } from "@/server/sms/aligo";
import { AUTH_SMS_ERROR, adminLabelForAuthSms, userMessageForAuthSms } from "@/server/sms/errors";

export async function sendAdminAuthSmsTest(input: { phone: string; confirmed: boolean }) {
  if (!input.confirmed) {
    return { ok: false as const, error: "테스트 발송은 확인 후에만 가능합니다." };
  }
  const phone = normalizeKrMobile(input.phone);
  const phoneError = validateKrMobileDigits(phone);
  if (phoneError) return { ok: false as const, error: phoneError };

  const sent = await dispatchAuthSms({
    phone,
    code: "000000",
    purpose: "SIGNUP",
    message: "[일산 가자 24시 스크린 골프]\n관리자 테스트 문자입니다.",
  });
  if (!sent.ok) {
    return {
      ok: false as const,
      errorCode: sent.errorCode,
      error: adminLabelForAuthSms(sent.errorCode),
      userMessage: sent.message,
    };
  }
  if (sent.testMode || isAligoTestModeOn()) {
    return {
      ok: false as const,
      errorCode: AUTH_SMS_ERROR.testMode,
      error: adminLabelForAuthSms(AUTH_SMS_ERROR.testMode),
      userMessage: userMessageForAuthSms(AUTH_SMS_ERROR.testMode),
      testMode: true,
    };
  }
  return { ok: true as const, testMode: false, provider: sent.provider };
}
