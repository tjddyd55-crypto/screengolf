import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchAuthSms } from "@/server/sms/aligo";
import { AUTH_SMS_ERROR } from "@/server/sms/errors";
import { queryAligoRemain } from "@/server/sms/remain";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("인증 문자 게이트웨이·잔여 조회", () => {
  it("명시한 게이트웨이 장애를 연결 실패로 구분한다", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("connect failed");
    });
    const result = await dispatchAuthSms({
      phone: "01012345678",
      code: "135790",
      purpose: "SIGNUP",
      env: {
        APP_ENV: "development",
        SMS_MODE: "live",
        AUTH_SMS_PROVIDER: "ec2-aligo",
        ALIGO_USER_ID: "aligo-user",
        ALIGO_API_KEY: "not-a-real-key",
        ALIGO_SENDER: "0211112222",
        ALIGO_TEST_MODE: "N",
        AUTH_SMS_GATEWAY_URL: "https://sms-gateway.example",
        AUTH_SMS_GATEWAY_TOKEN: "gateway-token",
      },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errorCode).toBe(AUTH_SMS_ERROR.gatewayUnreachable);
  });

  it("잔여 건수 조회는 모의 응답만 사용한다", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ result_code: 1, SMS_CNT: 12, LMS_CNT: 4, MMS_CNT: 1 })));
    const result = await queryAligoRemain({
      env: { ALIGO_USER_ID: "aligo-user", ALIGO_API_KEY: "not-a-real-key" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.smsCount).toBe(12);
    const firstCall = fetchImpl.mock.calls.at(0) as unknown as [string] | undefined;
    expect(String(firstCall?.[0] ?? "")).toContain("/remain/");
  });
});
