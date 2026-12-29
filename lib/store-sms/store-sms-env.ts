function readBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value.trim() === "") return fallback
  const normalized = value.trim().toLowerCase()
  if (["1", "true", "yes", "y", "on"].includes(normalized)) return true
  if (["0", "false", "no", "n", "off"].includes(normalized)) return false
  return fallback
}

export type StoreSmsProviderKind = "aligo" | "ec2-aligo"

export type StoreSmsEnv = {
  enabled: boolean
  dryRun: boolean
  provider: string
  gatewayUrl: string
  gatewayToken: string
  sender: string
  aligoUserId: string
  aligoApiKey: string
  cronSecret: string
  timezone: string
  gatewayTimeoutMs: number
}

export type StoreSmsLiveConfigValidation =
  | { ok: true; provider: StoreSmsProviderKind }
  | {
      ok: false
      provider: StoreSmsProviderKind | null
      errorCode: string
      errorMessage: string
      missing: string[]
    }

const DIRECT_ALIGO_ALIASES = new Set(["aligo", "aligo-direct", "direct-aligo"])
const EC2_GATEWAY_ALIASES = new Set(["ec2-aligo", "gateway", "ec2"])

export function getStoreSmsEnv(): StoreSmsEnv {
  const timeoutRaw = Number(process.env.STORE_SMS_GATEWAY_TIMEOUT_MS ?? 10000)
  const gatewayTimeoutMs =
    Number.isFinite(timeoutRaw) && timeoutRaw >= 3000
      ? Math.min(timeoutRaw, 20000)
      : 10000

  return {
    enabled: readBoolean(process.env.STORE_SMS_ENABLED, false),
    dryRun: readBoolean(process.env.STORE_SMS_DRY_RUN, true),
    provider: String(process.env.STORE_SMS_PROVIDER ?? "ec2-aligo").trim(),
    gatewayUrl: String(process.env.STORE_SMS_GATEWAY_URL ?? "")
      .trim()
      .replace(/\/$/, ""),
    gatewayToken: String(process.env.STORE_SMS_GATEWAY_TOKEN ?? "").trim(),
    sender: String(process.env.STORE_SMS_SENDER ?? "").replace(/\D/g, ""),
    aligoUserId: String(process.env.STORE_SMS_ALIGO_USER_ID ?? "").trim(),
    aligoApiKey: String(process.env.STORE_SMS_ALIGO_API_KEY ?? "").trim(),
    cronSecret: String(process.env.STORE_SMS_CRON_SECRET ?? "").trim(),
    timezone: String(process.env.STORE_SMS_TIMEZONE ?? "Asia/Seoul").trim() || "Asia/Seoul",
    gatewayTimeoutMs,
  }
}

function normalizeProviderName(provider: string): string {
  return provider.trim().toLowerCase().replace(/_/g, "-")
}

/**
 * STORE_SMS_PROVIDER 값을 발송 경로로 해석한다.
 * - aligo / aligo-direct / direct-aligo: Railway에서 알리고 API를 직접 호출
 * - ec2-aligo / gateway / ec2: 기존 EC2 중계 게이트웨이
 * 기본값과 알 수 없는 값의 하위 호환은 호출 측에서 처리한다.
 */
export function resolveStoreSmsProviderKind(
  provider: string,
): StoreSmsProviderKind | null {
  const normalized = normalizeProviderName(provider)
  if (!normalized) return "ec2-aligo"
  if (DIRECT_ALIGO_ALIASES.has(normalized)) return "aligo"
  if (EC2_GATEWAY_ALIASES.has(normalized)) return "ec2-aligo"
  return null
}

function missingDirectAligoVars(env: StoreSmsEnv): string[] {
  const missing: string[] = []
  if (!env.aligoApiKey) missing.push("STORE_SMS_ALIGO_API_KEY")
  if (!env.aligoUserId) missing.push("STORE_SMS_ALIGO_USER_ID")
  if (!env.sender) missing.push("STORE_SMS_SENDER")
  return missing
}

function missingEc2GatewayVars(env: StoreSmsEnv): string[] {
  const missing: string[] = []
  if (!env.gatewayUrl) missing.push("STORE_SMS_GATEWAY_URL")
  if (!env.gatewayToken) missing.push("STORE_SMS_GATEWAY_TOKEN")
  if (!env.sender) missing.push("STORE_SMS_SENDER")
  if (!env.aligoUserId) missing.push("STORE_SMS_ALIGO_USER_ID")
  if (!env.aligoApiKey) missing.push("STORE_SMS_ALIGO_API_KEY")
  return missing
}

function notConfiguredResult(
  provider: StoreSmsProviderKind,
  missing: string[],
): StoreSmsLiveConfigValidation {
  const errorCode =
    provider === "aligo" ? "aligo_not_configured" : "gateway_not_configured"
  const target = provider === "aligo" ? "알리고 직접 발송" : "문자 Gateway"
  return {
    ok: false,
    provider,
    errorCode,
    errorMessage: `${target} 환경변수가 설정되지 않았습니다. (${missing.join(", ")})`,
    missing,
  }
}

/** 실발송 직전에 선택된 provider에 필요한 환경변수만 검사한다. */
export function validateStoreSmsLiveConfig(
  env = getStoreSmsEnv(),
): StoreSmsLiveConfigValidation {
  const provider = resolveStoreSmsProviderKind(env.provider)
  if (!provider) {
    return {
      ok: false,
      provider: null,
      errorCode: "unsupported_provider",
      errorMessage: `지원하지 않는 STORE_SMS_PROVIDER 값입니다: ${env.provider}`,
      missing: [],
    }
  }

  const missing =
    provider === "aligo" ? missingDirectAligoVars(env) : missingEc2GatewayVars(env)
  if (missing.length > 0) return notConfiguredResult(provider, missing)
  return { ok: true, provider }
}

/** 실제 발송은 enabled=true 이고 dryRun=false 일 때만 허용한다. */
export function isStoreSmsLiveSendAllowed(env = getStoreSmsEnv()): boolean {
  return env.enabled && !env.dryRun
}

export function getStoreSmsModeLabel(env = getStoreSmsEnv()): {
  live: boolean
  label: string
} {
  if (isStoreSmsLiveSendAllowed(env)) {
    return { live: true, label: "실발송 활성화됨" }
  }
  return {
    live: false,
    label: "테스트 모드: 실제 문자가 발송되지 않습니다.",
  }
}
