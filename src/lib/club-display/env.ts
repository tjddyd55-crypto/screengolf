const MIN_TIMEOUT_MS = 3000
const MAX_TIMEOUT_MS = 5000
const DEFAULT_TIMEOUT_MS = 4000
const DEFAULT_STALE_MS = 30_000

export type ClubApiRuntimeConfig = {
  baseUrl: string | null
  apiKey: string | null
  timeoutMs: number
  staleAfterMs: number
  useMock: boolean
  storeId: string
}

function clampTimeout(raw: string | undefined): number {
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return DEFAULT_TIMEOUT_MS
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.round(parsed)))
}

function isMockEnabled(): boolean {
  const flag = (process.env.CLUB_API_USE_MOCK ?? "").trim().toLowerCase()
  if (flag === "1" || flag === "true" || flag === "yes") return true
  const nodeEnv = (process.env.NODE_ENV ?? "").trim()
  const appEnv = (process.env.APP_ENV ?? "").trim()
  if (nodeEnv === "test" || appEnv === "test") return true
  return false
}

export function getClubApiRuntimeConfig(): ClubApiRuntimeConfig {
  const internal = process.env.GAJA_INTERNAL_DISPLAY === "1"
  const baseUrl = internal ? "http://127.0.0.1:" + (Number(process.env.PORT) || 3000) : (process.env.CLUB_API_BASE_URL ?? "").trim() || null
  const apiKey = ((internal ? process.env.DISPLAY_API_KEY : process.env.CLUB_API_KEY) ?? "").trim() || null
  const staleRaw = Number(process.env.CLUB_API_STALE_MS)
  return {
    baseUrl,
    apiKey,
    timeoutMs: clampTimeout(process.env.CLUB_API_TIMEOUT_MS),
    staleAfterMs:
      Number.isFinite(staleRaw) && staleRaw > 0 ? staleRaw : DEFAULT_STALE_MS,
    useMock: isMockEnabled(),
    storeId: (process.env.CLUB_STORE_ID ?? "default").trim() || "default",
  }
}

export function isClubApiConfigured(
  config: ClubApiRuntimeConfig = getClubApiRuntimeConfig(),
): boolean {
  if (config.useMock) return true
  return Boolean(config.baseUrl && config.apiKey)
}

/** 로그·응답에 인증키를 남기지 않기 위한 안전 요약 */
export function describeClubApiConfig(
  config: ClubApiRuntimeConfig = getClubApiRuntimeConfig(),
): {
  configured: boolean
  useMock: boolean
  hasBaseUrl: boolean
  hasApiKey: boolean
  timeoutMs: number
} {
  return {
    configured: isClubApiConfigured(config),
    useMock: config.useMock,
    hasBaseUrl: Boolean(config.baseUrl),
    hasApiKey: Boolean(config.apiKey),
    timeoutMs: config.timeoutMs,
  }
}
