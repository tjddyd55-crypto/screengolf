"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type {
  ClubEventsPayload,
  ClubQrPayload,
  ClubRankingPayload,
  ClubRewardsPayload,
} from "@/lib/club-display/types"
import {
  enqueueDisplayEvents,
  eventDurationMs,
  filterNewEvents,
  rememberEventIds,
  type EventCursorState,
  type QueuedDisplayEvent,
} from "@/lib/club-display/events"
import { PENDING_CAP_USER_MESSAGE } from "@/lib/display/pairing-messages"

const CLIENT_VERSION = "club-display-1"
const QR_POLL_MS = 5000
const DATA_POLL_MS = 4000
const EVENT_POLL_MS = 2500
const HEARTBEAT_MS = 10_000

type ProxyResponse<T> = {
  success: boolean
  data: T | null
  stream?: "mock" | "live"
  stale?: boolean
  lastSuccessAt?: string | null
  error?: string | null
  pairingRequired?: boolean
}

async function readProxy<T>(path: string, deviceId: string): Promise<ProxyResponse<T>> {
  const res = await fetch(path, {
    cache: "no-store",
    credentials: "include",
    headers: { "X-Display-Device": deviceId },
  })
  const json = (await res.json()) as ProxyResponse<T> & {
    pairingRequired?: boolean
  }
  return { ...json, pairingRequired: json.pairingRequired || res.status === 401 }
}

export function useClubDisplayRuntime(input: {
  unitCode: string
  mode: string
  enabled: boolean
}) {
  const deviceId = `${input.unitCode}-screen`
  const [qr, setQr] = useState<ClubQrPayload | null>(null)
  const [ranking, setRanking] = useState<ClubRankingPayload | null>(null)
  const [rewards, setRewards] = useState<ClubRewardsPayload | null>(null)
  const [stale, setStale] = useState(false)
  const [qrRefreshFailed, setQrRefreshFailed] = useState(false)
  const [lastSuccessAt, setLastSuccessAt] = useState<string | null>(null)
  const [overlay, setOverlay] = useState<QueuedDisplayEvent | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [pairingRequired, setPairingRequired] = useState(false)
  const [pairingCode, setPairingCode] = useState<string | null>(null)
  const [pairingLabel, setPairingLabel] = useState<string | null>(null)
  const [pairingStatus, setPairingStatus] = useState("대기")
  const [pairingError, setPairingError] = useState<string | null>(null)
  const pairingRetryAtRef = useRef(0)
  const pairingInFlightRef = useRef(false)
  const pairingRef = useRef<{ deviceId: string; pairingCode: string } | null>(
    null,
  )

  const streamRef = useRef<string | null>(null)
  const cursorRef = useRef<EventCursorState>({ lastEventId: null, seenIds: [] })
  const queueRef = useRef<QueuedDisplayEvent[]>([])
  const playingRef = useRef(false)
  const overlayTimerRef = useRef<number | null>(null)
  const ackIdsRef = useRef<number[]>([])
  const lastSuccessAtRef = useRef<string | null>(null)

  const persistCursor = useCallback(
    async (lastEventId: string | null, cursor: string | null) => {
      try {
        const response = await fetch("/api/club-display/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            unitCode: input.unitCode,
            lastEventId,
            cursor,
            stream: streamRef.current,
          }),
        })
        return response.ok
      } catch {
        return false
      }
    },
    [input.unitCode],
  )

  const pendingAck = useRef<string | null>(null)
  const generation = useRef(0)
  const busy = useRef(false)

  const playNextRef = useRef<() => void>(() => undefined)

  const playNext = useCallback(() => {
    if (playingRef.current) return
    const next = queueRef.current.shift() ?? null
    if (!next) {
      setOverlay(null)
      return
    }
    playingRef.current = true
    setOverlay(next)
    overlayTimerRef.current = window.setTimeout(() => {
      cursorRef.current = rememberEventIds(cursorRef.current, next.ids)
      const ack = cursorRef.current.lastEventId
      if (ack) void persistCursor(ack, ack).then(ok => {
        if (!ok && cursorRef.current.lastEventId === ack) pendingAck.current = ack
      })
      playingRef.current = false
      setOverlay(null)
      playNextRef.current()
    }, eventDurationMs(next))
  }, [persistCursor])

  useEffect(() => {
    playNextRef.current = playNext
  }, [playNext])

  const ensureEnrolled = useCallback(async () => {
    const res = await fetch("/api/club-display/session", {
      cache: "no-store",
      credentials: "include",
    })
    const json = (await res.json()) as { enrolled?: boolean }
    if (json.enrolled) {
      setPairingRequired(false)
      return true
    }
    setPairingRequired(true)
    setQr(null)
    return false
  }, [])

  const ensurePairing = useCallback(async () => {
    if (pairingRef.current || pairingInFlightRef.current) return
    if (Date.now() < pairingRetryAtRef.current) return
    pairingInFlightRef.current = true
    const stored = window.sessionStorage.getItem("display-pairing")
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as {
          deviceId: string
          pairingCode: string
          label: string
        }
        pairingRef.current = {
          deviceId: parsed.deviceId,
          pairingCode: parsed.pairingCode,
        }
        setPairingCode(parsed.pairingCode)
        setPairingLabel(parsed.label)
        return
      } catch {
        window.sessionStorage.removeItem("display-pairing")
      }
    }
    try {
      const res = await fetch("/api/club-display/enroll/start", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unitCode: input.unitCode,
          label: `입구 ${input.unitCode}`,
        }),
      })
      const json = (await res.json()) as {
        success?: boolean
        error?: string
        code?: string
        data?: { deviceId: string; pairingCode: string; label: string }
      }
      if (!res.ok || !json.data) {
        pairingRetryAtRef.current = Date.now() + (res.status === 429 ? 30_000 : 8_000)
        const blocked =
          json.code === "PENDING_CAP" ||
          json.code === "RATE_LIMITED" ||
          res.status === 429
        setPairingCode(null)
        setPairingStatus(blocked ? "등록 요청 대기" : "등록 재시도")
        setPairingError(
          blocked
            ? PENDING_CAP_USER_MESSAGE
            : (json.error ?? "등록을 시작하지 못했습니다."),
        )
        return
      }
      pairingRef.current = {
        deviceId: json.data.deviceId,
        pairingCode: json.data.pairingCode,
      }
      window.sessionStorage.setItem(
        "display-pairing",
        JSON.stringify({
          deviceId: json.data.deviceId,
          pairingCode: json.data.pairingCode,
          label: json.data.label,
        }),
      )
      setPairingCode(json.data.pairingCode)
      setPairingLabel(json.data.label)
      setPairingStatus("관리자 승인 대기")
      setPairingError(null)
    } catch {
      pairingRetryAtRef.current = Date.now() + 8_000
      setPairingError("등록 서버에 연결하지 못했습니다.")
    } finally {
      pairingInFlightRef.current = false
    }
  }, [input.unitCode])

  const loadQr = useCallback(async () => {
    try {
      if (!(await ensureEnrolled())) {
        await ensurePairing()
        return
      }
      const json = await readProxy<ClubQrPayload>("/api/club-display/qr", deviceId)
      if (json.pairingRequired) {
        setPairingRequired(true)
        setQr(null)
        setQrRefreshFailed(true)
        return
      }
      if (json.data) {
        setPairingRequired(false)
        setQr(json.data)
        setQrRefreshFailed(false)
        setStale(Boolean(json.stale))
        const nextSuccessAt = json.lastSuccessAt ?? new Date().toISOString()
        lastSuccessAtRef.current = nextSuccessAt
        setLastSuccessAt(nextSuccessAt)
        return
      }
      setQrRefreshFailed(true)
      setStale(true)
    } catch {
      setQrRefreshFailed(true)
      setStale(true)
    }
  }, [deviceId, ensureEnrolled, ensurePairing])

  const claimPairing = useCallback(async () => {
    const current = pairingRef.current
    if (!current) return
    try {
      const res = await fetch("/api/club-display/enroll/claim", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(current),
      })
      const json = (await res.json()) as {
        success?: boolean
        data?: { status?: string }
        error?: string
      }
      if (json.data?.status === "invalid") {
        pairingRef.current = null
        window.sessionStorage.removeItem("display-pairing")
        setPairingCode(null)
        pairingRetryAtRef.current = Date.now() + 8_000
        return
      }
      if (json.data?.status === "approved") {
        setPairingRequired(false)
        setPairingStatus("승인됨")
        pairingRef.current = null
        window.sessionStorage.removeItem("display-pairing")
        await loadQr()
        return
      }
      if (!res.ok) {
        pairingRef.current = null
        window.sessionStorage.removeItem("display-pairing")
        setPairingCode(null)
        setPairingError(json.error ?? "등록 코드를 확인할 수 없습니다.")
        pairingRetryAtRef.current = Date.now() + 8_000
      }
    } catch {
      setPairingError("승인 상태를 확인하지 못했습니다.")
    }
  }, [loadQr])

  const loadRanking = useCallback(async () => {
    try {
      const clubs =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("mockClubs")
          : null
      const rankingPath = clubs
        ? `/api/club-display/ranking?clubs=${encodeURIComponent(clubs)}`
        : "/api/club-display/ranking"
      const key = "club-ranking:" + deviceId + ":" + rankingPath
      try {
        const cached = JSON.parse(sessionStorage.getItem(key) || "null")
        if (Array.isArray(cached?.clubs)) {
          setRanking(previous => previous ?? cached)
          if (!lastSuccessAtRef.current) setStale(true)
        }
      } catch { /* Storage may be disabled. */ }
      const json = await readProxy<ClubRankingPayload>(rankingPath, deviceId)
      if (json.data) {
        setRanking(json.data)
        if (!json.stale) {
          const { month, clubs, tieRule, updatedAt, serverTime, generatedAt } = json.data
          try {
            sessionStorage.setItem(key, JSON.stringify({ month, clubs, tieRule, updatedAt, serverTime, generatedAt }))
          } catch { /* Continue live playback without storage. */ }
        }
        setStale(Boolean(json.stale))
        const nextSuccessAt = json.lastSuccessAt ?? new Date().toISOString()
        lastSuccessAtRef.current = nextSuccessAt
        setLastSuccessAt(nextSuccessAt)
      } else {
        setStale(true)
      }
    } catch {
      setStale(true)
    }
  }, [deviceId])

  const loadRewards = useCallback(async () => {
    try {
      const json = await readProxy<ClubRewardsPayload>(
        "/api/club-display/rewards",
        deviceId,
      )
      if (json.data) {
        setRewards(json.data)
        setStale(Boolean(json.stale))
        const nextSuccessAt = json.lastSuccessAt ?? new Date().toISOString()
        lastSuccessAtRef.current = nextSuccessAt
        setLastSuccessAt(nextSuccessAt)
      } else {
        setStale(true)
      }
    } catch {
      setStale(true)
    }
  }, [deviceId])

  const loadEvents = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    const run = generation.current
    try {
      const ack = pendingAck.current
      if (ack && await persistCursor(ack, ack) && pendingAck.current === ack) pendingAck.current = null
      if (run !== generation.current || playingRef.current) return
      const json = await readProxy<ClubEventsPayload>(
        `/api/club-display/events?unit=${encodeURIComponent(input.unitCode)}`,
        deviceId,
      )
      if (run !== generation.current || !json.data || json.stale) return
      if (!json.stream) return
      if (streamRef.current && streamRef.current !== json.stream) {
        window.location.reload()
        return
      }
      streamRef.current = json.stream
      const fresh = filterNewEvents(json.data.events, cursorRef.current)
      if (fresh.length === 0) return
      // Keep chronological order so an achievement cannot acknowledge an earlier check-in.
      for (const event of fresh.slice(0, 12)) {
        queueRef.current = enqueueDisplayEvents(queueRef.current, [event])
      }
      playNext()
    } catch {
      // 이벤트 폴링 실패는 화면을 비우지 않는다.
    } finally {
      if (run === generation.current) busy.current = false
    }
  }, [deviceId, input.unitCode, persistCursor, playNext])

  const sendHeartbeat = useCallback(async () => {
    try {
      if (!(await ensureEnrolled())) return
      const res = await fetch("/api/club-display/heartbeat", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId,
          unitCode: input.unitCode,
          screen: input.unitCode,
          mode: input.mode,
          lastDataAt: lastSuccessAtRef.current,
          clientVersion: CLIENT_VERSION,
          ackCommandIds: ackIdsRef.current,
        }),
      })
      ackIdsRef.current = []
      const json = (await res.json()) as {
        data?: { commands?: Array<{ id: number; type: string }> }
      }
      for (const command of json.data?.commands ?? []) {
        ackIdsRef.current.push(command.id)
        if (command.type === "refresh" || command.type === "rotate_qr") {
          setReloadToken((value) => value + 1)
        }
      }
    } catch {
      // 하트비트 실패는 다음 주기에 재시도한다.
    }
  }, [deviceId, ensureEnrolled, input.mode, input.unitCode])

  useEffect(() => {
    if (!input.enabled) return
    let cancelled = false
    const timers: number[] = []

    const start = (fn: () => void, ms: number) => {
      fn()
      const id = window.setInterval(() => {
        if (!cancelled) fn()
      }, ms)
      timers.push(id)
    }

    if (input.mode === "club_qr") {
      start(() => void loadQr(), QR_POLL_MS)
      start(() => {
        if (pairingRequired) {
          void ensurePairing().then(() => claimPairing())
        }
      }, 3000)
    }
    if (input.mode === "club_ranking") {
      start(() => void loadRanking(), DATA_POLL_MS)
      start(() => void loadEvents(), EVENT_POLL_MS)
    }
    if (input.mode === "club_rewards") {
      start(() => void loadRewards(), DATA_POLL_MS)
      start(() => void loadEvents(), EVENT_POLL_MS)
    }
    start(() => void sendHeartbeat(), HEARTBEAT_MS)

    const generationRef = generation
    return () => {
      cancelled = true
      generationRef.current++
      busy.current = false
      timers.forEach((id) => window.clearInterval(id))
      if (overlayTimerRef.current != null) {
        window.clearTimeout(overlayTimerRef.current)
        overlayTimerRef.current = null
      }
      playingRef.current = false
      queueRef.current = []
      setOverlay(null)
    }
  }, [
    input.enabled,
    input.mode,
    loadEvents,
    loadQr,
    loadRanking,
    loadRewards,
    reloadToken,
    sendHeartbeat,
    pairingRequired,
    ensurePairing,
    claimPairing,
  ])

  useEffect(() => {
    return () => {
      if (overlayTimerRef.current != null) {
        window.clearTimeout(overlayTimerRef.current)
      }
    }
  }, [])

  return {
    qr,
    ranking,
    rewards,
    stale,
    qrRefreshFailed,
    lastSuccessAt,
    overlay,
    pairingRequired,
    pairingCode,
    pairingLabel,
    pairingStatus,
    pairingError,
  }
}
