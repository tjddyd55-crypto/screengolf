export type ClubApiMeta = {
  serverTime: string
  generatedAt: string
}

export type ClubQrPayload = ClubApiMeta & {
  token: string
  checkinUrl: string
  expiresAt: string
  ttlSeconds: number
  rotateAt: string
}

export type ClubRankingRow = {
  rank: number
  clubKey: string
  name: string
  checkins: number
  target: number
  rate: number
  remaining: number
  nextReward: string | null
  achievedRewards: string[]
  badge: string | null
}

export type ClubRankingPayload = ClubApiMeta & {
  month: string
  clubs: ClubRankingRow[]
  tieRule: string
  updatedAt: string
}

export type ClubRewardTier = {
  target: number
  rewardName: string
  quantity: number
}

export type ClubRewardEvent = {
  eventKey: string
  title: string
  tiers: ClubRewardTier[]
}

export type ClubAchievedReward = {
  clubKey: string
  name: string
  tierTarget: number
  rewardName: string
}

export type ClubRewardsPayload = ClubApiMeta & {
  month: string
  events: ClubRewardEvent[]
  achievedClubs: ClubAchievedReward[]
}

export type ClubDisplayEventType = "checkin" | "achievement"

export type ClubDisplayEvent = {
  id: string
  type: ClubDisplayEventType
  clubKey: string
  clubName: string
  monthCheckins: number
  remainingToNext: number | null
  rewardName?: string
  tierTarget?: number
  occurredAt: string
}

export type ClubEventsPayload = ClubApiMeta & {
  cursor: string
  events: ClubDisplayEvent[]
}

export type ClubHeartbeatCommand = {
  id: string
  type: "refresh" | "rotate_qr"
}

export type ClubHeartbeatPayload = {
  deviceId: string
  label: string
  unit: string
  screen: string
  mode: string
  lastDataAt: string | null
  clientVersion: string
}

export type ClubHeartbeatResponse = ClubApiMeta & {
  ok: boolean
  commands: ClubHeartbeatCommand[]
}

export type ClubFetchResult<T> = {
  data: T | null
  stale: boolean
  lastSuccessAt: string | null
  error: string | null
  source: "live" | "cache" | "mock" | "unavailable"
}
