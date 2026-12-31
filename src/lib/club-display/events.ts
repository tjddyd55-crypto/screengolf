import type { ClubDisplayEvent } from "./types"

export const CHECKIN_TOAST_MS = 5000
export const ACHIEVEMENT_MS = 7000
export const MAX_EVENT_QUEUE = 12
export const MAX_SEEN_EVENT_IDS = 200
export const BATCH_CHECKIN_THRESHOLD = 3

export type QueuedDisplayEvent =
  | {
      kind: "checkin"
      ids: string[]
      clubName: string
      increment: number
      monthCheckins: number
      remainingToNext: number | null
    }
  | {
      kind: "achievement"
      ids: string[]
      clubName: string
      monthCheckins: number
      rewardName: string
      tierTarget: number | null
    }

export type EventCursorState = {
  lastEventId: string | null
  seenIds: string[]
}

function compareEventId(a: string, b: string): number {
  const na = Number(a)
  const nb = Number(b)
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb
  return a.localeCompare(b)
}

export function isEventAlreadySeen(
  eventId: string,
  state: EventCursorState,
): boolean {
  if (state.seenIds.includes(eventId)) return true
  if (!state.lastEventId) return false
  return compareEventId(eventId, state.lastEventId) <= 0
}

export function rememberEventIds(
  state: EventCursorState,
  ids: string[],
): EventCursorState {
  const merged = [...state.seenIds]
  let lastEventId = state.lastEventId
  for (const id of ids) {
    if (!merged.includes(id)) merged.push(id)
    if (!lastEventId || compareEventId(id, lastEventId) > 0) {
      lastEventId = id
    }
  }
  return {
    lastEventId,
    seenIds: merged.slice(-MAX_SEEN_EVENT_IDS),
  }
}

export function filterNewEvents(
  events: ClubDisplayEvent[],
  state: EventCursorState,
): ClubDisplayEvent[] {
  return events
    .filter(event => event.id != null && String(event.id).trim() !== "")
    .map(event => ({ ...event, id: String(event.id) }))
    .filter(event => !isEventAlreadySeen(event.id, state))
}

function toQueued(event: ClubDisplayEvent): QueuedDisplayEvent {
  if (event.type === "achievement") {
    return {
      kind: "achievement",
      ids: [event.id],
      clubName: event.clubName,
      monthCheckins: event.monthCheckins,
      rewardName: event.rewardName ?? "상품",
      tierTarget: event.tierTarget ?? null,
    }
  }
  return {
    kind: "checkin",
    ids: [event.id],
    clubName: event.clubName,
    increment: 1,
    monthCheckins: event.monthCheckins,
    remainingToNext: event.remainingToNext,
  }
}

/** 같은 동호회 연속 체크인은 묶고, 달성 이벤트는 앞에 둔다. */
export function enqueueDisplayEvents(
  queue: QueuedDisplayEvent[],
  incoming: ClubDisplayEvent[],
): QueuedDisplayEvent[] {
  const next = [...queue]
  const achievements = incoming.filter((event) => event.type === "achievement")
  const checkins = incoming.filter((event) => event.type === "checkin")

  for (const event of achievements) {
    next.push(toQueued(event))
  }

  for (const event of checkins) {
    const last = next[next.length - 1]
    if (
      last &&
      last.kind === "checkin" &&
      last.clubName === event.clubName
    ) {
      last.ids.push(event.id)
      last.increment += 1
      last.monthCheckins = event.monthCheckins
      last.remainingToNext = event.remainingToNext
      continue
    }
    next.push(toQueued(event))
  }

  if (next.length <= MAX_EVENT_QUEUE) return next

  const overflow = next.splice(0, next.length - MAX_EVENT_QUEUE)
  const batchedCheckins = overflow.filter((item) => item.kind === "checkin")
  if (batchedCheckins.length >= BATCH_CHECKIN_THRESHOLD) {
    const ids = batchedCheckins.flatMap((item) => item.ids)
    const last = batchedCheckins[batchedCheckins.length - 1]!
    next.unshift({
      kind: "checkin",
      ids,
      clubName: `${batchedCheckins.length}개 동호회`,
      increment: batchedCheckins.reduce((sum, item) => sum + item.increment, 0),
      monthCheckins: last.monthCheckins,
      remainingToNext: last.remainingToNext,
    })
  }
  return next.slice(-MAX_EVENT_QUEUE)
}

export function eventDurationMs(event: QueuedDisplayEvent): number {
  return event.kind === "achievement" ? ACHIEVEMENT_MS : CHECKIN_TOAST_MS
}
