import { describe, expect, it } from "vitest"
import {
  enqueueDisplayEvents,
  filterNewEvents,
  isEventAlreadySeen,
  rememberEventIds,
} from "@/lib/club-display/events"
import {
  resolveRotationIndex,
  selectPlayableRotationItems,
} from "@/lib/club-display/rotation"
import {
  formatClubRankingStatus,
  sortClubRanking,
} from "@/lib/club-display/ranking"
import {
  containsClubApiSecret,
  containsPersonalData,
  stripPersonalData,
} from "@/lib/club-display/sanitize"
import { describeClubApiConfig } from "@/lib/club-display/env"
import { isClubCacheStale } from "@/lib/club-display/stale"
import {
  formatKstClock,
  formatStoredKst,
  getKstYearMonth,
} from "@/lib/club-display/timezone"
import { DISPLAY_MODE_LABELS, isClubDisplayMode } from "@/lib/admin/constants"
import {
  buildClubHeartbeatPayload,
  heartbeatPayloadContainsSecret,
} from "@/lib/club-display/heartbeat-payload"
import { enrollmentStatusLabel } from "@/lib/display/enrollment-status"
import { evaluateBroadcastState } from "@/lib/display/broadcast-state"

describe("club display modes", () => {
  it("recognizes new club modes", () => {
    expect(isClubDisplayMode("club_qr")).toBe(true)
    expect(isClubDisplayMode("club_ranking")).toBe(true)
    expect(isClubDisplayMode("ranking")).toBe(false)
  })

  it("treats club scenes as broadcastable without assets", () => {
    const state = evaluateBroadcastState({
      unitActive: true,
      unitId: 1,
      mode: "club_qr",
      currentSceneId: 9,
      currentScene: {
        id: 9,
        name: "QR",
        mode: "club_qr",
        is_active: true,
        display_unit_id: 1,
        notice_id: null,
        media_full_file_id: null,
        media_left_file_id: null,
        media_right_file_id: null,
      },
      sceneProbe: {
        noticeRenderable: false,
        mediaFullRenderable: false,
        mediaSplitRenderable: false,
      },
      settingsProbe: {
        noticeRenderable: false,
        mediaFullRenderable: false,
        mediaSplitRenderable: false,
      },
    })
    expect(state.status).toBe("BROADCASTING")
  })
})

describe("event de-dupe and queue", () => {
  it("does not replay events at or before the last cursor", () => {
    const state = rememberEventIds(
      { lastEventId: null, seenIds: [] },
      ["1001"],
    )
    expect(isEventAlreadySeen("1001", state)).toBe(true)
    expect(isEventAlreadySeen("1000", state)).toBe(true)
    expect(isEventAlreadySeen("1002", state)).toBe(false)
    const fresh = filterNewEvents(
      [
        {
          id: "1001",
          type: "checkin",
          clubKey: "a",
          clubName: "일산골프사랑",
          monthCheckins: 87,
          remainingToNext: 13,
          occurredAt: "2026-12-30T13:00:00+09:00",
        },
        {
          id: "1002",
          type: "checkin",
          clubKey: "a",
          clubName: "일산골프사랑",
          monthCheckins: 88,
          remainingToNext: 12,
          occurredAt: "2026-12-30T13:00:02+09:00",
        },
      ],
      state,
    )
    expect(fresh.map((event) => event.id)).toEqual(["1002"])
  })

  it("normalizes numeric event IDs before comparing stored text cursors", () => {
    const raw = JSON.parse('[{"id":41},{"id":42}]')
    const fresh = filterNewEvents(raw, { lastEventId: "41", seenIds: ["41"] })
    expect(fresh.map(event => event.id)).toEqual(["42"])
  })

  it("batches consecutive check-ins for the same club", () => {
    const queued = enqueueDisplayEvents(
      [],
      [
        {
          id: "1",
          type: "checkin",
          clubKey: "a",
          clubName: "일산골프사랑",
          monthCheckins: 87,
          remainingToNext: 13,
          occurredAt: "t1",
        },
        {
          id: "2",
          type: "checkin",
          clubKey: "a",
          clubName: "일산골프사랑",
          monthCheckins: 88,
          remainingToNext: 12,
          occurredAt: "t2",
        },
      ],
    )
    expect(queued).toHaveLength(1)
    expect(queued[0]?.kind).toBe("checkin")
    if (queued[0]?.kind === "checkin") {
      expect(queued[0].increment).toBe(2)
    }
  })
})

describe("rotation", () => {
  it("skips empty screens and uses wall-clock duration", () => {
    const playable = selectPlayableRotationItems(
      [
        { sceneId: 1, enabled: true, durationSec: 10, sortOrder: 1, empty: false },
        { sceneId: 2, enabled: true, durationSec: 10, sortOrder: 2, empty: true },
        { sceneId: 3, enabled: true, durationSec: 10, sortOrder: 3, empty: false },
      ],
      true,
    )
    expect(playable.map((item) => item.sceneId)).toEqual([1, 3])
    const atStart = resolveRotationIndex({
      items: playable,
      startedAtMs: 0,
      nowMs: 0,
      loop: true,
    })
    expect(atStart.item?.sceneId).toBe(1)
    const later = resolveRotationIndex({
      items: playable,
      startedAtMs: 0,
      nowMs: 10_000,
      loop: true,
    })
    expect(later.item?.sceneId).toBe(3)
  })
})

describe("ranking tie rule", () => {
  it("sorts by checkins, then rate, then name", () => {
    const sorted = sortClubRanking([
      {
        rank: 0,
        clubKey: "b",
        name: "나다",
        checkins: 10,
        target: 20,
        rate: 50,
        remaining: 10,
        nextReward: null,
        achievedRewards: [],
        badge: null,
      },
      {
        rank: 0,
        clubKey: "a",
        name: "가다",
        checkins: 10,
        target: 10,
        rate: 100,
        remaining: 0,
        nextReward: null,
        achievedRewards: [],
        badge: null,
      },
    ])
    expect(sorted[0]?.clubKey).toBe("a")
    expect(sorted[0]?.rank).toBe(1)
  })

  it("renders an achieved reward status once", () => {
    expect(
      formatClubRankingStatus({
        badge: "달성",
        nextReward: null,
        achievedRewards: ["연동테스트상품"],
      }),
    ).toBe("달성 · 연동테스트상품")
    expect(
      formatClubRankingStatus({
        badge: "달성",
        nextReward: null,
        achievedRewards: ["달성 연동테스트상품"],
      }),
    ).toBe("달성 · 연동테스트상품")
    expect(
      formatClubRankingStatus({
        badge: "달성",
        nextReward: null,
        achievedRewards: ["연동테스트상품"],
      }),
    ).not.toMatch(/달성\s+달성/)
  })
})

describe("privacy and secrets", () => {
  it("strips personal fields from display payloads", () => {
    const cleaned = stripPersonalData({
      name: "일산골프사랑",
      phone: "01012345678",
      memberId: "m-1",
      clubs: [{ name: "한강버디회", nickname: "회원닉" }],
    })
    expect(cleaned).toEqual({
      name: "일산골프사랑",
      clubs: [{ name: "한강버디회" }],
    })
    expect(containsPersonalData(cleaned)).toBe(false)
  })

  it("never includes the API key in public config", () => {
    process.env.CLUB_API_KEY = "super-secret-club-key"
    process.env.CLUB_API_BASE_URL = "https://example.invalid"
    const summary = describeClubApiConfig()
    expect(containsClubApiSecret(summary, "super-secret-club-key")).toBe(false)
    expect(JSON.stringify(summary)).not.toContain("super-secret-club-key")
    delete process.env.CLUB_API_KEY
    delete process.env.CLUB_API_BASE_URL
  })
})

describe("KST display time", () => {
  it("formats clocks and months in Asia/Seoul even when UTC is previous day", () => {
    const utcEvening = new Date("2026-01-31T15:30:00.000Z")
    expect(getKstYearMonth(utcEvening)).toBe("2026-02")
    expect(formatKstClock(utcEvening)).toBe("2026.02.01 00:30:00")
  })

  it("treats timezone-less SQLite timestamps as UTC before showing KST", () => {
    expect(formatStoredKst("2026-01-31 15:30:00")).toBe("2026.02.01 00:30:00")
  })
})

describe("stale cache window", () => {
  it("marks cache stale only after the configured window", () => {
    expect(isClubCacheStale(1_000, 20_000, 30_000)).toBe(false)
    expect(isClubCacheStale(1_000, 40_000, 30_000)).toBe(true)
    expect(isClubCacheStale(null, 20_000, 30_000)).toBe(true)
  })
})

describe("club heartbeat payload", () => {
  it("sends enrolled label and unit without device secrets", () => {
    const payload = buildClubHeartbeatPayload({
      deviceId: "device-public-id",
      label: "입구 PC",
      unit: "display-1",
      screen: "display-1",
      mode: "club_qr",
      lastDataAt: "2026-12-30T03:00:00.000Z",
      clientVersion: "club-display-1",
    })
    expect(payload).toEqual({
      deviceId: "device-public-id",
      label: "입구 PC",
      unit: "display-1",
      screen: "display-1",
      mode: "club_qr",
      lastDataAt: "2026-12-30T03:00:00.000Z",
      clientVersion: "club-display-1",
    })
    expect(heartbeatPayloadContainsSecret(payload)).toBe(false)
    expect(JSON.stringify(payload)).not.toMatch(/credential|secret|cookie|apiKey/i)
  })
})

describe("admin Korean labels", () => {
  it("shows enrollment and club modes in Korean", () => {
    expect(enrollmentStatusLabel("pending")).toBe("대기")
    expect(enrollmentStatusLabel("approved")).toBe("승인됨")
    expect(enrollmentStatusLabel("revoked")).toBe("폐기됨")
    expect(DISPLAY_MODE_LABELS.club_qr).toBe("동호회 QR 체크인")
    expect(DISPLAY_MODE_LABELS.club_ranking).toBe("동호회 체크인 순위")
    expect(DISPLAY_MODE_LABELS.club_rewards).toBe("동호회 상품 달성")
  })
})
