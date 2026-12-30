export const MIN_ROTATION_DURATION_SEC = 5
export const MAX_ROTATION_DURATION_SEC = 300
export const DEFAULT_ROTATION_DURATION_SEC = 15

export type RotationItemInput = {
  sceneId: number
  enabled: boolean
  durationSec: number
  sortOrder: number
  empty?: boolean
}

export type RotationPlaybackItem = RotationItemInput & {
  durationSec: number
}

export function clampDurationSec(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ROTATION_DURATION_SEC
  return Math.min(
    MAX_ROTATION_DURATION_SEC,
    Math.max(MIN_ROTATION_DURATION_SEC, Math.round(value)),
  )
}

export function selectPlayableRotationItems(
  items: RotationItemInput[],
  skipEmpty: boolean,
): RotationPlaybackItem[] {
  return items
    .filter((item) => item.enabled)
    .filter((item) => !(skipEmpty && item.empty))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.sceneId - b.sceneId)
    .map((item) => ({
      ...item,
      durationSec: clampDurationSec(item.durationSec),
    }))
}

export function totalRotationDurationMs(items: RotationPlaybackItem[]): number {
  return items.reduce((sum, item) => sum + item.durationSec * 1000, 0)
}

/**
 * 경과 시간 기준으로 현재 순환 항목을 고른다.
 * setInterval 누적 오차를 피하기 위해 wall clock을 사용한다.
 */
export function resolveRotationIndex(input: {
  items: RotationPlaybackItem[]
  startedAtMs: number
  nowMs: number
  loop: boolean
}): { index: number; item: RotationPlaybackItem | null; cycleComplete: boolean } {
  const { items, startedAtMs, nowMs, loop } = input
  if (items.length === 0) {
    return { index: 0, item: null, cycleComplete: true }
  }

  const total = totalRotationDurationMs(items)
  if (total <= 0) {
    return { index: 0, item: items[0] ?? null, cycleComplete: false }
  }

  let elapsed = Math.max(0, nowMs - startedAtMs)
  if (!loop && elapsed >= total) {
    const last = items[items.length - 1]!
    return { index: items.length - 1, item: last, cycleComplete: true }
  }
  if (loop) {
    elapsed %= total
  }

  let cursor = 0
  for (let i = 0; i < items.length; i += 1) {
    cursor += items[i]!.durationSec * 1000
    if (elapsed < cursor) {
      return { index: i, item: items[i]!, cycleComplete: false }
    }
  }

  const last = items[items.length - 1]!
  return { index: items.length - 1, item: last, cycleComplete: !loop }
}

export const PROPOSED_MONITOR2_ROTATION = [
  { mode: "club_ranking", durationSec: 20, label: "동호회 전체 순위" },
  { mode: "club_rewards", durationSec: 15, label: "이달의 상품 및 이벤트" },
  { mode: "ranking", durationSec: 20, label: "기존 월간 골프 랭킹" },
  { mode: "notice", durationSec: 15, label: "매장 공지" },
] as const
