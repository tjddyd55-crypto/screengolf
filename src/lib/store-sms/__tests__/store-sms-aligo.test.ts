import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  ALIGO_SEND_URL,
  buildAligoSendForm,
  parseAligoSendResponse,
} from "@/lib/store-sms/store-sms-aligo"
import { estimateSmsByteLength } from "@/lib/store-sms/store-sms-message"
import {
  resolveStoreSmsProviderKind,
  validateStoreSmsLiveConfig,
} from "@/lib/store-sms/store-sms-env"

const ALIGO_ENV = {
  aligoApiKey: "test-aligo-key",
  aligoUserId: "store-user",
  sender: "0212345678",
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

function applyLiveAligoEnv(overrides: Record<string, string | undefined> = {}) {
  process.env.STORE_SMS_ENABLED = "true"
  process.env.STORE_SMS_DRY_RUN = "false"
  process.env.STORE_SMS_PROVIDER = "aligo"
  process.env.STORE_SMS_ALIGO_API_KEY = ALIGO_ENV.aligoApiKey
  process.env.STORE_SMS_ALIGO_USER_ID = ALIGO_ENV.aligoUserId
  process.env.STORE_SMS_SENDER = ALIGO_ENV.sender
  delete process.env.STORE_SMS_GATEWAY_URL
  delete process.env.STORE_SMS_GATEWAY_TOKEN
  for (const [key, value] of Object.entries(overrides)) {
    if (value == null) delete process.env[key]
    else process.env[key] = value
  }
}

describe("aligo request formatting", () => {
  it("builds SMS form fields without a title", () => {
    const form = buildAligoSendForm(
      { to: "010-1234-5678", message: "짧은 안내" },
      ALIGO_ENV,
    )

    expect(form.get("key")).toBe(ALIGO_ENV.aligoApiKey)
    expect(form.get("user_id")).toBe(ALIGO_ENV.aligoUserId)
    expect(form.get("sender")).toBe(ALIGO_ENV.sender)
    expect(form.get("receiver")).toBe("01012345678")
    expect(form.get("msg")).toBe("짧은 안내")
    expect(form.get("msg_type")).toBe("SMS")
    expect(form.get("title")).toBeNull()
    expect(form.get("testmode_yn")).toBe("N")
  })

  it("adds a truncated LMS title when the body exceeds 90 bytes", () => {
    const form = buildAligoSendForm(
      {
        to: "01012345678",
        message: "가".repeat(50),
        title: "아주 긴 캠페인 제목을 잘라서 알리고 LMS 제목 제한에 맞춥니다",
      },
      ALIGO_ENV,
    )

    expect(form.get("msg_type")).toBe("LMS")
    expect(form.get("title")).toBeTruthy()
    expect(estimateSmsByteLength(form.get("title") ?? "")).toBeLessThanOrEqual(40)
    expect(form.get("title")).not.toBe(
      "아주 긴 캠페인 제목을 잘라서 알리고 LMS 제목 제한에 맞춥니다",
    )
  })
})

describe("aligo response parsing", () => {
  it("parses a successful send", () => {
    const parsed = parseAligoSendResponse({
      httpStatus: 200,
      body: {
        result_code: 1,
        message: "success",
        msg_id: 123456789,
        success_cnt: 1,
        error_cnt: 0,
        msg_type: "SMS",
      },
      bodyText: null,
      networkError: false,
    })

    expect(parsed.success).toBe(true)
    expect(parsed.messageId).toBe("123456789")
    expect(parsed.errorCode).toBeNull()
  })

  it("keeps Aligo IP whitelist error message", () => {
    const parsed = parseAligoSendResponse({
      httpStatus: 200,
      body: {
        result_code: -101,
        message: "인증오류입니다.-IP",
      },
      bodyText: null,
      networkError: false,
    })

    expect(parsed.success).toBe(false)
    expect(parsed.errorCode).toBe("ip_not_allowed")
    expect(parsed.errorMessage).toBe("인증오류입니다.-IP")
  })

  it("keeps Aligo insufficient points error message", () => {
    const parsed = parseAligoSendResponse({
      httpStatus: 200,
      body: {
        result_code: "-201",
        message: "전송가능 건수 부족(충전잔액부족)",
      },
      bodyText: null,
      networkError: false,
    })

    expect(parsed.success).toBe(false)
    expect(parsed.errorCode).toBe("insufficient_balance")
    expect(parsed.errorMessage).toBe("전송가능 건수 부족(충전잔액부족)")
  })

  it("maps network failures separately from Aligo API errors", () => {
    const parsed = parseAligoSendResponse({
      httpStatus: 0,
      body: null,
      bodyText: null,
      networkError: true,
    })

    expect(parsed.success).toBe(false)
    expect(parsed.errorCode).toBe("network_error")
    expect(parsed.errorMessage).toBe("알리고 네트워크 오류가 발생했습니다.")
  })
})

describe("store-sms provider routing and live config", () => {
  const original = { ...process.env }

  beforeEach(() => {
    process.env = { ...original }
  })

  afterEach(() => {
    process.env = { ...original }
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("resolves direct Aligo aliases case-insensitively", () => {
    expect(resolveStoreSmsProviderKind("ALIGO")).toBe("aligo")
    expect(resolveStoreSmsProviderKind("aligo-direct")).toBe("aligo")
    expect(resolveStoreSmsProviderKind("direct_aligo")).toBe("aligo")
    expect(resolveStoreSmsProviderKind("ec2-aligo")).toBe("ec2-aligo")
    expect(resolveStoreSmsProviderKind("")).toBe("ec2-aligo")
  })

  it("does not require gateway env vars in direct Aligo live mode", () => {
    applyLiveAligoEnv()
    const result = validateStoreSmsLiveConfig()
    expect(result).toEqual({ ok: true, provider: "aligo" })
  })

  it("requires Aligo credentials in direct Aligo live mode", () => {
    applyLiveAligoEnv({ STORE_SMS_ALIGO_API_KEY: "" })
    const result = validateStoreSmsLiveConfig()
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errorCode).toBe("aligo_not_configured")
    expect(result.missing).toContain("STORE_SMS_ALIGO_API_KEY")
  })

  it("still requires gateway env vars in ec2-aligo live mode", () => {
    applyLiveAligoEnv({
      STORE_SMS_PROVIDER: "ec2-aligo",
      STORE_SMS_GATEWAY_URL: "",
      STORE_SMS_GATEWAY_TOKEN: "",
    })
    const result = validateStoreSmsLiveConfig()
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errorCode).toBe("gateway_not_configured")
    expect(result.missing).toEqual(
      expect.arrayContaining(["STORE_SMS_GATEWAY_URL", "STORE_SMS_GATEWAY_TOKEN"]),
    )
  })

  it("posts form-encoded payload to Aligo in direct mode", async () => {
    applyLiveAligoEnv({ STORE_SMS_PROVIDER: "ALIGO" })
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        result_code: 1,
        message: "success",
        msg_id: 9988,
        success_cnt: 1,
        error_cnt: 0,
        msg_type: "SMS",
      }),
    )
    vi.stubGlobal("fetch", fetchMock)

    const { sendStoreSms } = await import("@/lib/store-sms/store-sms-gateway")
    const result = await sendStoreSms({
      to: "01012345678",
      message: "테스트",
      campaignId: 7,
      recipientId: 3,
    })

    expect(result.success).toBe(true)
    expect(result.provider).toBe("aligo")
    expect(result.messageId).toBe("9988")
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(ALIGO_SEND_URL)
    expect(init.method).toBe("POST")
    expect(init.headers).toMatchObject({
      "Content-Type": "application/x-www-form-urlencoded",
    })
    const form = new URLSearchParams(String(init.body))
    expect(form.get("key")).toBe(ALIGO_ENV.aligoApiKey)
    expect(form.get("user_id")).toBe(ALIGO_ENV.aligoUserId)
    expect(form.get("receiver")).toBe("01012345678")
    expect(form.get("msg_type")).toBe("SMS")
    expect(result.requestSummary).not.toHaveProperty("key")
    expect(JSON.stringify(result.requestSummary)).not.toContain(ALIGO_ENV.aligoApiKey)
  })

  it("records Aligo API error text instead of a generic network error", async () => {
    applyLiveAligoEnv()
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          result_code: -101,
          message: "인증오류입니다.-IP",
        }),
      ),
    )

    const { sendStoreSms } = await import("@/lib/store-sms/store-sms-gateway")
    const result = await sendStoreSms({
      to: "01012345678",
      message: "테스트",
    })

    expect(result.success).toBe(false)
    expect(result.errorCode).toBe("ip_not_allowed")
    expect(result.errorMessage).toBe("인증오류입니다.-IP")
  })

  it("records a network error when Aligo cannot be reached", async () => {
    applyLiveAligoEnv()
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")))

    const { sendStoreSms } = await import("@/lib/store-sms/store-sms-gateway")
    const result = await sendStoreSms({
      to: "01012345678",
      message: "테스트",
    })

    expect(result.success).toBe(false)
    expect(result.errorCode).toBe("network_error")
    expect(result.errorMessage).toBe("알리고 네트워크 오류가 발생했습니다.")
  })

  it("keeps posting to the EC2 gateway when provider is ec2-aligo", async () => {
    applyLiveAligoEnv({
      STORE_SMS_PROVIDER: "ec2-aligo",
      STORE_SMS_GATEWAY_URL: "https://sms-gateway.example",
      STORE_SMS_GATEWAY_TOKEN: "gateway-token",
    })
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        success: true,
        providerMessageId: "gw-1",
      }),
    )
    vi.stubGlobal("fetch", fetchMock)

    const { sendStoreSms } = await import("@/lib/store-sms/store-sms-gateway")
    const result = await sendStoreSms({
      to: "01012345678",
      message: "테스트",
    })

    expect(result.success).toBe(true)
    expect(result.provider).toBe("ec2-aligo")
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://sms-gateway.example/send")
  })

  it("does not call Aligo when dry-run is enabled", async () => {
    applyLiveAligoEnv({ STORE_SMS_DRY_RUN: "true" })
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const { sendStoreSms } = await import("@/lib/store-sms/store-sms-gateway")
    const result = await sendStoreSms({
      to: "01012345678",
      message: "테스트",
    })

    expect(result.success).toBe(true)
    expect(result.dryRun).toBe(true)
    expect(result.provider).toBe("aligo")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
