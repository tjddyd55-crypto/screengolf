import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALIGO_SEND_URL, dispatchAuthSms } from "@/server/sms/aligo";
import { requestVerificationCode, verifyPhoneCode } from "@/server/sms/verification";
import { prisma } from "@/lib/prisma";
import { AUTH_SMS_ERROR } from "@/server/sms/errors";
import { resolveAligoCredentials } from "@/server/sms/credentials";
import { resolveAuthSmsTransport } from "@/server/sms/flags";
import { mapAligoResult } from "@/server/sms/errors";

const envSnapshot = { ...process.env };

afterAll(async () => {
  await prisma.$disconnect();
});

afterEach(() => {
  process.env.APP_ENV = envSnapshot.APP_ENV;
  process.env.SMS_MODE = envSnapshot.SMS_MODE;
  process.env.SMS_TEST_CODE = envSnapshot.SMS_TEST_CODE;
  process.env.ALIGO_USER_ID = envSnapshot.ALIGO_USER_ID;
  process.env.ALIGO_API_KEY = envSnapshot.ALIGO_API_KEY;
  process.env.ALIGO_SENDER = envSnapshot.ALIGO_SENDER;
  process.env.ALIGO_TEST_MODE = envSnapshot.ALIGO_TEST_MODE;
  process.env.STORE_SMS_ALIGO_API_KEY = envSnapshot.STORE_SMS_ALIGO_API_KEY;
  process.env.STORE_SMS_ALIGO_USER_ID = envSnapshot.STORE_SMS_ALIGO_USER_ID;
  process.env.STORE_SMS_SENDER = envSnapshot.STORE_SMS_SENDER;
  process.env.STORE_SMS_PROVIDER = envSnapshot.STORE_SMS_PROVIDER;
  process.env.STORE_SMS_ENABLED = envSnapshot.STORE_SMS_ENABLED;
  process.env.STORE_SMS_DRY_RUN = envSnapshot.STORE_SMS_DRY_RUN;
  process.env.AUTH_SMS_PROVIDER = envSnapshot.AUTH_SMS_PROVIDER;
  process.env.SIGNUP_SMS_ENABLED = envSnapshot.SIGNUP_SMS_ENABLED;
  vi.unstubAllGlobals();
});

function aligoEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    APP_ENV: "development",
    SMS_MODE: "live",
    ALIGO_USER_ID: "aligo-user",
    ALIGO_API_KEY: "not-a-real-key",
    ALIGO_SENDER: "02-1111-2222",
    ALIGO_TEST_MODE: "Y",
    AUTH_SMS_PROVIDER: "aligo",
    SMS_SEND_TIMEOUT_MS: "3000",
    ...overrides,
  };
}

describe("알리고 발송 본문", () => {
  it("폼 필드와 테스트 모드를 알리고 형식 그대로 보낸다", async () => {
    const bodies: string[] = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return new Response(JSON.stringify({ result_code: "1", success_cnt: 1, msg_id: "m1" }));
    });
    const result = await dispatchAuthSms({
      phone: "01012345678",
      code: "135790",
      purpose: "SIGNUP",
      env: aligoEnv(),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.testMode).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(ALIGO_SEND_URL, expect.objectContaining({ method: "POST" }));
    const params = new URLSearchParams(bodies[0]);
    expect(params.get("user_id")).toBe("aligo-user");
    expect(params.get("key")).toBe("not-a-real-key");
    expect(params.get("sender")).toBe("0211112222");
    expect(params.get("receiver")).toBe("01012345678");
    expect(params.get("testmode_yn")).toBe("Y");
    expect(params.get("msg")).toContain("135790");
    expect(params.get("msg")).toContain("일산 가자 24시 스크린 골프");
  });

  it("거절되면 공개 지연 문구만 반환하고 내부 메시지를 숨긴다", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ result_code: "-101", success_cnt: 0, message: "secret" })));
    const result = await dispatchAuthSms({
      phone: "01012345678",
      code: "135790",
      purpose: "SIGNUP",
      env: aligoEnv({ ALIGO_TEST_MODE: "N" }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).not.toContain("secret");
      expect(result.errorCode).toBe(AUTH_SMS_ERROR.aligoAuthFailed);
    }
  });

  it("매장 문자 계정으로 인증정보를 대체한다", () => {
    const credentials = resolveAligoCredentials({
      STORE_SMS_ALIGO_USER_ID: "store-user",
      STORE_SMS_ALIGO_API_KEY: "store-key",
      STORE_SMS_SENDER: "02-9999-8888",
    });
    expect(credentials.ready).toBe(true);
    expect(credentials.usedStoreFallback).toBe(true);
    expect(credentials.sender).toBe("0299998888");
  });

  it("기본 경로는 알리고 직접 발송이고 게이트웨이는 명시할 때만 쓴다", () => {
    expect(resolveAuthSmsTransport({})).toBe("aligo");
    expect(resolveAuthSmsTransport({ STORE_SMS_PROVIDER: "ec2-aligo" })).toBe("aligo");
    expect(resolveAuthSmsTransport({ AUTH_SMS_PROVIDER: "ec2-aligo" })).toBe("gateway");
  });

  it("알리고 결과 코드를 원인별로 구분한다", () => {
    expect(mapAligoResult(-101, "인증오류입니다.")).toBe(AUTH_SMS_ERROR.aligoAuthFailed);
    expect(mapAligoResult(-101, "허용되지 않은 IP입니다.")).toBe(AUTH_SMS_ERROR.ipNotAllowed);
    expect(mapAligoResult(-103, "발신번호 미등록")).toBe(AUTH_SMS_ERROR.senderNotRegistered);
    expect(mapAligoResult(-109, "잔액 부족")).toBe(AUTH_SMS_ERROR.insufficientBalance);
  });
});

const TEST_PHONES = ["01088880001", "01088880002", "01088880003", "01088880004", "01088880005", "01088880006", "01088880007"];
const TEST_IPS = ["10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4", "10.0.0.5", "10.0.0.6", "10.0.0.7"];

describe("인증번호 수명", () => {
  beforeEach(async () => {
    await prisma.phoneVerification.deleteMany({
      where: { OR: [{ phone: { in: TEST_PHONES } }, { requestIp: { in: TEST_IPS } }] },
    });
    await prisma.verificationGuard.deleteMany({
      where: { OR: [{ phone: { in: TEST_PHONES } }, { ip: { in: TEST_IPS } }] },
    });
  });

  it("테스트 모드에서는 고정 번호를 보여주고 네트워크를 호출하지 않는다", async () => {
    const fetchImpl = vi.fn();
    vi.stubGlobal("fetch", fetchImpl);
    const sent = await requestVerificationCode({ phone: "01088880001", purpose: "SIGNUP", ip: "10.0.0.1" });
    expect(sent.ok).toBe(true);
    if (sent.ok) expect(sent.data.debugCode).toBe("135790");
    expect(fetchImpl).not.toHaveBeenCalled();
    const verified = await verifyPhoneCode({ phone: "01088880001", purpose: "SIGNUP", code: "135790", ip: "10.0.0.1" });
    expect(verified.ok).toBe(true);
  });

  it("한 번 쓴 번호와 다시 발급한 이전 번호는 거부한다", async () => {
    await requestVerificationCode({ phone: "01088880002", purpose: "SIGNUP", ip: "10.0.0.2" });
    await prisma.phoneVerification.updateMany({
      where: { phone: "01088880002" },
      data: { createdAt: new Date(Date.now() - 70_000) },
    });
    await requestVerificationCode({ phone: "01088880002", purpose: "SIGNUP", ip: "10.0.0.2" });
    const rows = await prisma.phoneVerification.findMany({ where: { phone: "01088880002" }, orderBy: { createdAt: "asc" } });
    expect(rows[0]?.invalidatedAt).not.toBeNull();
    const first = await verifyPhoneCode({ phone: "01088880002", purpose: "SIGNUP", code: "135790", ip: "10.0.0.2" });
    const second = await verifyPhoneCode({ phone: "01088880002", purpose: "SIGNUP", code: "135790", ip: "10.0.0.2" });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
  });

  it("1분 안 재요청과 만료, 다섯 번 오입력 후 잠금을 막는다", async () => {
    const phone = "01088880003";
    const first = await requestVerificationCode({ phone, purpose: "LOGIN", ip: "10.0.0.3" });
    const second = await requestVerificationCode({ phone, purpose: "LOGIN", ip: "10.0.0.3" });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.code).toBe("SMS_GAP");

    await prisma.phoneVerification.updateMany({ where: { phone }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await verifyPhoneCode({ phone, purpose: "LOGIN", code: "135790", ip: "10.0.0.3" });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.code).toBe("CODE_EXPIRED");

    await prisma.phoneVerification.updateMany({
      where: { phone },
      data: { expiresAt: new Date(Date.now() + 60_000), createdAt: new Date(Date.now() - 70_000) },
    });
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const wrong = await verifyPhoneCode({ phone, purpose: "LOGIN", code: "000000", ip: "10.0.0.3" });
      expect(wrong.ok).toBe(false);
    }
    const locked = await verifyPhoneCode({ phone, purpose: "LOGIN", code: "000000", ip: "10.0.0.3" });
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.code).toBe("TOO_MANY_ATTEMPTS");
    const blocked = await verifyPhoneCode({ phone, purpose: "LOGIN", code: "135790", ip: "10.0.0.3" });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe("VERIFY_LOCKED");
  });

  it("운영 환경에서는 테스트 번호를 받지 않고 응답에 코드를 넣지 않는다", async () => {
    process.env.APP_ENV = "production";
    process.env.SMS_MODE = "test";
    process.env.ALIGO_USER_ID = "aligo-user";
    process.env.ALIGO_API_KEY = "not-a-real-key";
    process.env.ALIGO_SENDER = "0211112222";
    process.env.ALIGO_TEST_MODE = "N";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ result_code: "1", success_cnt: 1, msg_id: "live" }))),
    );
    const sent = await requestVerificationCode({ phone: "01088880004", purpose: "SIGNUP", ip: "10.0.0.4" });
    expect(sent.ok).toBe(true);
    if (sent.ok) expect(sent.data.debugCode).toBeUndefined();
    const accepted = await verifyPhoneCode({ phone: "01088880004", purpose: "SIGNUP", code: "135790", ip: "10.0.0.4" });
    expect(accepted.ok).toBe(false);
  });

  it("운영에서 알리고 테스트 모드 응답은 발송 성공으로 보지 않는다", async () => {
    process.env.APP_ENV = "production";
    process.env.SMS_MODE = "live";
    process.env.ALIGO_USER_ID = "aligo-user";
    process.env.ALIGO_API_KEY = "not-a-real-key";
    process.env.ALIGO_SENDER = "0211112222";
    process.env.ALIGO_TEST_MODE = "Y";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ result_code: "1", success_cnt: 1, msg_id: "test" }))),
    );
    const sent = await requestVerificationCode({ phone: "01088880005", purpose: "SIGNUP", ip: "10.0.0.5" });
    expect(sent.ok).toBe(false);
    if (!sent.ok) expect(sent.code).toBe(AUTH_SMS_ERROR.testMode);
    const row = await prisma.phoneVerification.findFirst({ where: { phone: "01088880005" } });
    expect(row?.deliveryStatus).toBe("FAILED");
  });

  it("매장 DRY_RUN과 ENABLED는 회원 인증 발송을 막지 않는다", async () => {
    process.env.APP_ENV = "development";
    process.env.SMS_MODE = "live";
    process.env.STORE_SMS_ENABLED = "false";
    process.env.STORE_SMS_DRY_RUN = "true";
    process.env.STORE_SMS_ALIGO_USER_ID = "store-user";
    process.env.STORE_SMS_ALIGO_API_KEY = "store-key";
    process.env.STORE_SMS_SENDER = "0211112222";
    delete process.env.ALIGO_USER_ID;
    delete process.env.ALIGO_API_KEY;
    delete process.env.ALIGO_SENDER;
    process.env.ALIGO_TEST_MODE = "N";
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ result_code: "1", success_cnt: 1, msg_id: "live" })));
    vi.stubGlobal("fetch", fetchImpl);
    const sent = await requestVerificationCode({ phone: "01088880006", purpose: "SIGNUP", ip: "10.0.0.6" });
    expect(sent.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalled();
  });

  it("동시 요청은 한 건만 통과한다", async () => {
    const phone = "01088880007";
    const [first, second] = await Promise.all([
      requestVerificationCode({ phone, purpose: "SIGNUP", ip: "10.0.0.7" }),
      requestVerificationCode({ phone, purpose: "SIGNUP", ip: "10.0.0.7" }),
    ]);
    const okCount = [first, second].filter((row) => row.ok).length;
    expect(okCount).toBe(1);
  });
});
