import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALIGO_SEND_URL, dispatchAuthSms } from "@/server/sms/aligo";
import { requestVerificationCode, verifyPhoneCode } from "@/server/sms/verification";
import { prisma } from "@/lib/prisma";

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
  vi.unstubAllGlobals();
});

function aligoEnv(): NodeJS.ProcessEnv {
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
    expect(fetchImpl).toHaveBeenCalledWith(ALIGO_SEND_URL, expect.objectContaining({ method: "POST" }));
    const params = new URLSearchParams(bodies[0]);
    expect(params.get("user_id")).toBe("aligo-user");
    expect(params.get("key")).toBe("not-a-real-key");
    expect(params.get("sender")).toBe("0211112222");
    expect(params.get("receiver")).toBe("01012345678");
    expect(params.get("testmode_yn")).toBe("Y");
    expect(params.get("msg")).toContain("135790");
  });

  it("거절되면 한 번 재시도하고 공개 지연 문구만 반환한다", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ result_code: "-101", success_cnt: 0, message: "secret" })));
    const result = await dispatchAuthSms({
      phone: "01012345678",
      code: "135790",
      purpose: "SIGNUP",
      env: aligoEnv(),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).not.toContain("secret");
  });
});

const TEST_PHONES = ["01088880001", "01088880002", "01088880003", "01088880004"];
const TEST_IPS = ["10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4"];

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
});
