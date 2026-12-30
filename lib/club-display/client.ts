import {
  describeClubApiConfig,
  getClubApiRuntimeConfig,
  isClubApiConfigured,
  type ClubApiRuntimeConfig,
} from "./env"
import { readClubCache, writeClubCache } from "./cache"
import {
  buildMockEventsPayload,
  buildMockQrPayload,
  buildMockRankingPayload,
  buildMockRewardsPayload,
} from "./fixtures"
import { isClubCacheStale } from "./stale"
import { getKstYearMonth } from "./timezone"
import { containsClubApiSecret, stripPersonalData } from "./sanitize"
import type {
  ClubEventsPayload,
  ClubFetchResult,
  ClubHeartbeatPayload,
  ClubHeartbeatResponse,
  ClubQrPayload,
  ClubRankingPayload,
  ClubRewardsPayload,
} from "./types"

const MAX_ATTEMPTS = 3
const BASE_BACKOFF_MS = 200

type JsonRecord = Record<string, unknown>

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function backoffMs(attempt: number): number {
  return BASE_BACKOFF_MS * 2 ** attempt
}

function asRecord(value: unknown): JsonRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as JsonRecord
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function buildHeaders(
  config: ClubApiRuntimeConfig,
  deviceId?: string,
): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Cache-Control": "no-store",
  }
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`
  }
  if (deviceId) {
    headers["X-Display-Device"] = deviceId
  }
  return headers
}

async function requestClubApi<T>(
  path: string,
  options?: {
    method?: "GET" | "POST"
    body?: unknown
    deviceId?: string
    cacheKey?: string
  },
): Promise<ClubFetchResult<T>> {
  const config = getClubApiRuntimeConfig()
  const cacheKey = options?.cacheKey ?? path

  if (config.useMock) {
    return {
      data: null,
      stale: false,
      lastSuccessAt: new Date().toISOString(),
      error: null,
      source: "mock",
    }
  }

  if (!isClubApiConfigured(config) || !config.baseUrl) {
    const cached = readClubCache<T>(cacheKey)
    return {
      data: cached?.data ?? null,
      stale: true,
      lastSuccessAt: cached ? new Date(cached.savedAtMs).toISOString() : null,
      error: "동호회 API가 설정되지 않았습니다.",
      source: cached ? "cache" : "unavailable",
    }
  }

  let lastError = "동호회 API 요청에 실패했습니다."

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        `${config.baseUrl.replace(/\/$/, "")}${path}`,
        {
          method: options?.method ?? "GET",
          headers: {
            ...buildHeaders(config, options?.deviceId),
            ...(options?.body ? { "Content-Type": "application/json" } : {}),
          },
          body: options?.body ? JSON.stringify(options.body) : undefined,
          cache: "no-store",
        },
        config.timeoutMs,
      )

      if (!response.ok) {
        lastError = `동호회 API 오류 (${response.status})`
        if (response.status === 401 || response.status === 403) break
      } else {
        const json = (await response.json()) as unknown
        const sanitized = stripPersonalData(json) as T
        if (containsClubApiSecret(sanitized, config.apiKey)) {
          throw new Error("응답에 인증 정보가 포함되어 차단했습니다.")
        }
        writeClubCache(cacheKey, sanitized)
        return {
          data: sanitized,
          stale: false,
          lastSuccessAt: new Date().toISOString(),
          error: null,
          source: "live",
        }
      }
    } catch (error) {
      lastError =
        error instanceof Error ? error.message : "동호회 API 요청에 실패했습니다."
    }

    if (attempt < MAX_ATTEMPTS - 1) {
      await sleep(backoffMs(attempt))
    }
  }

  const cached = readClubCache<T>(cacheKey)
  const stale = isClubCacheStale(
    cached?.savedAtMs ?? null,
    Date.now(),
    config.staleAfterMs,
  )
  return {
    data: cached?.data ?? null,
    stale,
    lastSuccessAt: cached ? new Date(cached.savedAtMs).toISOString() : null,
    error: lastError,
    source: cached ? "cache" : "unavailable",
  }
}

function withMock<T>(factory: () => T): ClubFetchResult<T> {
  return {
    data: factory(),
    stale: false,
    lastSuccessAt: new Date().toISOString(),
    error: null,
    source: "mock",
  }
}

export async function fetchClubQr(
  deviceId?: string,
): Promise<ClubFetchResult<ClubQrPayload>> {
  const config = getClubApiRuntimeConfig()
  if (config.useMock) return withMock(() => buildMockQrPayload())
  return requestClubApi<ClubQrPayload>(
    `/api/display/v1/qr?storeId=${encodeURIComponent(config.storeId)}`,
    { deviceId, cacheKey: "qr" },
  )
}

export async function fetchClubRanking(
  month?: string,
  deviceId?: string,
  mockClubCount?: number,
): Promise<ClubFetchResult<ClubRankingPayload>> {
  const config = getClubApiRuntimeConfig()
  const resolvedMonth = month ?? getKstYearMonth()
  if (config.useMock) {
    return withMock(() => buildMockRankingPayload(new Date(), mockClubCount))
  }
  const query = `?month=${encodeURIComponent(resolvedMonth)}`
  return requestClubApi<ClubRankingPayload>(
    `/api/display/v1/club-ranking${query}`,
    { deviceId, cacheKey: `ranking:${resolvedMonth}` },
  )
}

export async function fetchClubRewards(
  month?: string,
  deviceId?: string,
): Promise<ClubFetchResult<ClubRewardsPayload>> {
  const config = getClubApiRuntimeConfig()
  const resolvedMonth = month ?? getKstYearMonth()
  if (config.useMock) return withMock(() => buildMockRewardsPayload())
  const query = `?month=${encodeURIComponent(resolvedMonth)}`
  return requestClubApi<ClubRewardsPayload>(
    `/api/display/v1/club-rewards${query}`,
    { deviceId, cacheKey: `rewards:${resolvedMonth}` },
  )
}

export async function fetchClubEvents(
  after: string | null,
  deviceId?: string,
): Promise<ClubFetchResult<ClubEventsPayload>> {
  const config = getClubApiRuntimeConfig()
  if (config.useMock) return withMock(() => buildMockEventsPayload(after))
  const query = after ? `?after=${encodeURIComponent(after)}` : ""
  return requestClubApi<ClubEventsPayload>(`/api/display/v1/events${query}`, {
    deviceId,
    cacheKey: "events",
  })
}

export async function postClubHeartbeat(
  payload: ClubHeartbeatPayload,
): Promise<ClubFetchResult<ClubHeartbeatResponse>> {
  const config = getClubApiRuntimeConfig()
  if (config.useMock) {
    const iso = new Date().toISOString()
    return withMock(() => ({
      ok: true,
      commands: [],
      serverTime: iso,
      generatedAt: iso,
    }))
  }
  return requestClubApi<ClubHeartbeatResponse>("/api/display/v1/heartbeat", {
    method: "POST",
    body: payload,
    deviceId: payload.deviceId,
    cacheKey: "heartbeat",
  })
}

export function getClubApiPublicStatus() {
  return describeClubApiConfig()
}

export function parseMonthParam(value: string | null): string | undefined {
  if (!value) return undefined
  return /^\d{4}-\d{2}$/.test(value) ? value : undefined
}

export function isRecord(value: unknown): value is JsonRecord {
  return asRecord(value) !== null
}
