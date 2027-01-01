import { readBoard, type Board, type Feed } from "@/lib/sg-ranking/display-feed"
import type { DisplayStatePayload } from "@/lib/display/types"

const RANKING_PREFIX = "gaja:display:ranking:v1:"
const SCENE_PREFIX = "gaja:display:scene:v1:"
const UPDATED_PREFIX = "gaja:display:updated:v1:"

const BLOCKED_SCENE_KEYS = ["checkinUrl", "token", "phone", "memberId", "password"]

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined"
}

export function rankingStorageKey(feed: Feed): string {
  return RANKING_PREFIX + feed
}

export function readCachedBoard(feed: Feed, date = new Date()): Board | null {
  if (!canUseStorage()) return null
  try {
    return readBoard(feed, JSON.parse(window.localStorage.getItem(rankingStorageKey(feed)) ?? "null"), date)
  } catch {
    return null
  }
}

export function writeCachedBoard(feed: Feed, board: Board): void {
  if (!canUseStorage()) return
  try {
    window.localStorage.setItem(
      rankingStorageKey(feed),
      JSON.stringify({ success: true, ...board }),
    )
    window.localStorage.setItem(UPDATED_PREFIX + feed, board.updatedAt ?? new Date().toISOString())
  } catch {
    /* Kiosk storage may be unavailable. */
  }
}

export function readCachedUpdatedAt(feed: Feed): string | null {
  if (!canUseStorage()) return null
  try {
    return window.localStorage.getItem(UPDATED_PREFIX + feed)
  } catch {
    return null
  }
}

function containsBlockedSecret(value: unknown): boolean {
  const text = JSON.stringify(value)
  return BLOCKED_SCENE_KEYS.some((key) => text.includes(`"${key}"`))
}

export function readCachedScene(unitCode: string): DisplayStatePayload | null {
  if (!canUseStorage()) return null
  try {
    const raw = window.localStorage.getItem(SCENE_PREFIX + unitCode)
    if (!raw) return null
    const parsed = JSON.parse(raw) as DisplayStatePayload
    if (!parsed || typeof parsed !== "object" || !("mode" in parsed)) return null
    if (parsed.mode === "club_qr") return { mode: "ranking", broadcastStatus: "BROADCASTING", hasRenderableContent: true }
    if (containsBlockedSecret(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

export function writeCachedScene(unitCode: string, state: DisplayStatePayload): void {
  if (!canUseStorage()) return
  if (state.mode === "club_qr") return
  if (containsBlockedSecret(state)) return
  try {
    window.localStorage.setItem(SCENE_PREFIX + unitCode, JSON.stringify(state))
  } catch {
    /* Keep the in-memory scene. */
  }
}

export function nextRetryDelayMs(attempt: number, baseMs = 2000, maxMs = 60000): number {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt))
  return exp
}
