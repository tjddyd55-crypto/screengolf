import type {
  ClubDisplayEvent,
  ClubEventsPayload,
  ClubQrPayload,
  ClubRankingPayload,
  ClubRewardsPayload,
} from "./types"

const SERVICE_CHECKIN_BASE = "https://example.invalid/checkin"

function kstNowIso(now = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000)
  return kst.toISOString().replace("Z", "+09:00")
}

function currentMonth(now = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000)
  const year = kst.getUTCFullYear()
  const month = String(kst.getUTCMonth() + 1).padStart(2, "0")
  return `${year}-${month}`
}

export function buildMockQrPayload(now = new Date()): ClubQrPayload {
  const ttlSeconds = 60
  const expires = new Date(now.getTime() + ttlSeconds * 1000)
  const iso = kstNowIso(now)
  return {
    token: `mock-qr-${Math.floor(now.getTime() / (ttlSeconds * 1000))}`,
    checkinUrl: `${SERVICE_CHECKIN_BASE}?store=default&t=${Math.floor(now.getTime() / 1000)}`,
    expiresAt: expires.toISOString(),
    ttlSeconds,
    rotateAt: expires.toISOString(),
    serverTime: iso,
    generatedAt: iso,
  }
}

export function buildMockRankingPayload(now = new Date()): ClubRankingPayload {
  const iso = kstNowIso(now)
  return {
    month: currentMonth(now),
    tieRule: "체크인 횟수 내림차순, 동률이면 목표 달성률, 그다음 동호회명",
    updatedAt: iso,
    serverTime: iso,
    generatedAt: iso,
    clubs: [
      {
        rank: 1,
        clubKey: "club_alpha",
        name: "일산골프사랑",
        checkins: 87,
        target: 100,
        rate: 87,
        remaining: 13,
        nextReward: "무료 이용권 3장",
        achievedRewards: ["골프공 1세트", "무료 이용권 1장"],
        badge: "달성 임박",
      },
      {
        rank: 2,
        clubKey: "club_bravo",
        name: "한강버디회",
        checkins: 64,
        target: 100,
        rate: 64,
        remaining: 36,
        nextReward: "무료 이용권 3장",
        achievedRewards: ["골프공 1세트", "무료 이용권 1장"],
        badge: null,
      },
      {
        rank: 3,
        clubKey: "club_charlie",
        name: "저녁라운드",
        checkins: 51,
        target: 50,
        rate: 100,
        remaining: 0,
        nextReward: null,
        achievedRewards: ["골프공 1세트", "무료 이용권 1장"],
        badge: "목표 달성",
      },
      {
        rank: 4,
        clubKey: "club_delta",
        name: "주말스크린",
        checkins: 42,
        target: 50,
        rate: 84,
        remaining: 8,
        nextReward: "무료 이용권 1장",
        achievedRewards: ["골프공 1세트"],
        badge: null,
      },
      {
        rank: 5,
        clubKey: "club_echo",
        name: "새벽이글스",
        checkins: 28,
        target: 30,
        rate: 93,
        remaining: 2,
        nextReward: "골프공 1세트",
        achievedRewards: [],
        badge: "달성 임박",
      },
      {
        rank: 6,
        clubKey: "club_foxtrot",
        name: "가족골프단",
        checkins: 19,
        target: 30,
        rate: 63,
        remaining: 11,
        nextReward: "골프공 1세트",
        achievedRewards: [],
        badge: null,
      },
    ],
  }
}

export function buildMockRewardsPayload(now = new Date()): ClubRewardsPayload {
  const iso = kstNowIso(now)
  return {
    month: currentMonth(now),
    serverTime: iso,
    generatedAt: iso,
    events: [
      {
        eventKey: "monthly-checkin",
        title: "이달의 동호회 체크인 상품",
        tiers: [
          { target: 30, rewardName: "골프공 1세트", quantity: 1 },
          { target: 50, rewardName: "무료 이용권 1장", quantity: 1 },
          { target: 100, rewardName: "무료 이용권 3장", quantity: 3 },
          { target: 150, rewardName: "무료 이용권 5장", quantity: 5 },
          { target: 200, rewardName: "무료 이용권 8장", quantity: 8 },
        ],
      },
    ],
    achievedClubs: [
      {
        clubKey: "club_charlie",
        name: "저녁라운드",
        tierTarget: 50,
        rewardName: "무료 이용권 1장",
      },
    ],
  }
}

const MOCK_EVENTS: ClubDisplayEvent[] = [
  {
    id: "1001",
    type: "checkin",
    clubKey: "club_alpha",
    clubName: "일산골프사랑",
    monthCheckins: 87,
    remainingToNext: 13,
    occurredAt: "2026-12-30T13:00:00+09:00",
  },
  {
    id: "1002",
    type: "achievement",
    clubKey: "club_charlie",
    clubName: "저녁라운드",
    monthCheckins: 50,
    remainingToNext: 50,
    rewardName: "무료 이용권 1장",
    tierTarget: 50,
    occurredAt: "2026-12-30T13:00:05+09:00",
  },
]

export function buildMockEventsPayload(
  after: string | null,
  now = new Date(),
): ClubEventsPayload {
  const iso = kstNowIso(now)
  const afterId = after ? Number(after) : 0
  const events = MOCK_EVENTS.filter((event) => Number(event.id) > afterId)
  const cursor =
    events.length > 0 ? events[events.length - 1]!.id : after || "1000"
  return {
    cursor,
    events,
    serverTime: iso,
    generatedAt: iso,
  }
}
