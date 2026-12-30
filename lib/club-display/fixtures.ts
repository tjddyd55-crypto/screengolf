import type {
  ClubDisplayEvent,
  ClubEventsPayload,
  ClubQrPayload,
  ClubRankingPayload,
  ClubRankingRow,
  ClubRewardsPayload,
} from "./types"
import { getKstYearMonth, kstNowIso } from "./timezone"

const SERVICE_CHECKIN_BASE = "https://example.invalid/checkin"

const MOCK_CLUB_NAMES = [
  "일산골프사랑",
  "한강버디회",
  "저녁라운드",
  "주말스크린",
  "새벽이글스",
  "가족골프단",
  "호수뷰회",
  "버디클럽",
  "이글스윙",
  "파크골프단",
  "티샷모임",
  "그린나래",
  "핀하이",
  "라운드원",
  "스코어업",
  "클럽하우스",
]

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

function buildMockClubRow(index: number): ClubRankingRow {
  const checkins = Math.max(8, 92 - index * 5)
  const target = checkins >= 50 ? 100 : 50
  const remaining = Math.max(0, target - checkins)
  const rate = Math.min(100, Math.round((checkins / target) * 100))
  return {
    rank: index + 1,
    clubKey: `club_${index + 1}`,
    name: MOCK_CLUB_NAMES[index] ?? `동호회 ${index + 1}`,
    checkins,
    target,
    rate,
    remaining,
    nextReward: remaining > 0 ? "무료 이용권 1장" : null,
    achievedRewards: remaining === 0 ? ["골프공 1세트"] : [],
    badge: remaining === 0 ? "목표 달성" : remaining <= 5 ? "달성 임박" : null,
  }
}

export function buildMockRankingPayload(
  now = new Date(),
  clubCount = 6,
): ClubRankingPayload {
  const iso = kstNowIso(now)
  const count = Math.min(16, Math.max(1, Math.round(clubCount) || 6))
  return {
    month: getKstYearMonth(now),
    tieRule: "체크인 횟수 내림차순, 동률이면 목표 달성률, 그다음 동호회명",
    updatedAt: iso,
    serverTime: iso,
    generatedAt: iso,
    clubs: Array.from({ length: count }, (_, index) => buildMockClubRow(index)),
  }
}

export function buildMockRewardsPayload(now = new Date()): ClubRewardsPayload {
  const iso = kstNowIso(now)
  return {
    month: getKstYearMonth(now),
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
        clubKey: "club_3",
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
    clubKey: "club_1",
    clubName: "일산골프사랑",
    monthCheckins: 87,
    remainingToNext: 13,
    occurredAt: "2026-12-30T13:00:00+09:00",
  },
  {
    id: "1002",
    type: "achievement",
    clubKey: "club_3",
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
