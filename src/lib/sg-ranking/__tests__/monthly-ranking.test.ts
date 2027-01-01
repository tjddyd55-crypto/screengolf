import { describe, expect, it } from "vitest"
import {
  getCurrentMonthDateRange,
  getKoreaYearMonth,
  getLastMonthDateRange,
  getMonthDateRange,
  getMonthKey,
  getPreviousMonth,
  shouldRunMonthlyFinalJob,
} from "../date-range"
import { generateRanking, takeTop } from "../ranking-generator"
import type { PlayerRecord } from "../admin-scraper"
import {
  getDataDir,
  getStoreDbPath,
  isPersistentVolumeConfigured,
} from "@/lib/storage/data-paths"
import path from "node:path"
import { readBoard, keepSameMonth } from "../display-feed"

describe("golf display continuity", () => {
  const dec = new Date("2026-12-31T14:59:59Z")
  const jan = new Date("2026-12-31T15:00:00Z")
  const data = [{ rank: 1, nickname: "test", handicap: 1, privateField: true }]
  const payload = { success: true, year: 2026, month: 12, data }

  it("keeps only public ranking fields and restores the same month during an outage", () => {
    const board = readBoard("current-month", payload, dec)
    expect(board?.data[0]).toEqual({ rank: 1, nickname: "test", handicap: 1 })
    expect(keepSameMonth(board, "current-month", dec)?.stale).toBe(true)
    expect(keepSameMonth(board, "current-month", jan)).toBeNull()
    expect(readBoard("last-month", payload, jan)?.month).toBe(12)
    expect(readBoard("current-month", payload, jan)).toBeNull()
  })

  it("accepts a successful empty current-month board and rejects failed payloads", () => {
    const empty = readBoard("current-month", { ...payload, data: [], status: "empty" }, dec)
    expect(empty?.data).toEqual([])
    expect(empty?.status).toBe("empty")
    for (const patch of [{ success: false }, { data: [null] }, { data: "bad" }]) {
      expect(readBoard("current-month", { ...payload, ...patch }, dec)).toBeNull()
    }
  })

  it("does not reuse previous-month ranking after the calendar month changes", () => {
    const board = readBoard("current-month", payload, dec)
    expect(keepSameMonth(board, "current-month", jan)).toBeNull()
  })
})

describe("date-range", () => {
  it("1월 기준 지난달이 전년도 12월로 계산된다", () => {
    const previous = getPreviousMonth(2026, 1)
    expect(previous).toEqual({ year: 2025, month: 12 })

    const range = getMonthDateRange(previous.year, previous.month)
    expect(range).toEqual({
      monthKey: "2025-12",
      startDate: "2025-12-01",
      endDate: "2025-12-31",
    })
  })

  it("3월 기준 윤년/평년 2월 말일을 올바르게 계산한다", () => {
    expect(getMonthDateRange(2024, 2)).toEqual({
      monthKey: "2024-02",
      startDate: "2024-02-01",
      endDate: "2024-02-29",
    })

    expect(getMonthDateRange(2025, 2)).toEqual({
      monthKey: "2025-02",
      startDate: "2025-02-01",
      endDate: "2025-02-28",
    })
  })

  it("7월 기준 지난달이 6월 1일~30일이다", () => {
    const july = new Date("2026-07-11T12:00:00+09:00")
    const lastMonth = getLastMonthDateRange(july)

    expect(lastMonth.year).toBe(2026)
    expect(lastMonth.month).toBe(6)
    expect(lastMonth.startDate).toBe("2026-06-01")
    expect(lastMonth.endDate).toBe("2026-06-30")
  })

  it("한국 시간대에서 날짜가 하루 밀리지 않는다", () => {
    const kstMidnight = new Date("2026-07-01T00:30:00+09:00")
    const { year, month } = getKoreaYearMonth(kstMidnight)

    expect(year).toBe(2026)
    expect(month).toBe(7)

    const current = getCurrentMonthDateRange(kstMidnight)
    expect(current.startDate).toBe("2026-07-01")
  })

  it("지난달/이번달 monthKey가 분리된다", () => {
    const date = new Date("2026-07-11T12:00:00+09:00")
    const current = getCurrentMonthDateRange(date)
    const last = getLastMonthDateRange(date)

    expect(current.monthKey).toBe("2026-07")
    expect(last.monthKey).toBe("2026-06")
    expect(current.monthKey).not.toBe(last.monthKey)
  })

  it("마감은 한국 시간 말일 23:50 한 분만 허용한다", () => {
    for (const day of ["2026-12-31", "2024-02-29", "2025-02-28", "2026-04-30"]) {
      expect(shouldRunMonthlyFinalJob(new Date(day + "T14:49:59Z"))).toBe(false)
      expect(shouldRunMonthlyFinalJob(new Date(day + "T14:50:00Z"))).toBe(true)
      expect(shouldRunMonthlyFinalJob(new Date(day + "T14:51:00Z"))).toBe(false)
      expect(shouldRunMonthlyFinalJob(new Date(day + "T15:10:00Z"))).toBe(false)
    }
  })
})

describe("ranking-generator", () => {
  it("보정치 0이 누락되지 않는다", () => {
    const players: PlayerRecord[] = [
      { nickname: "zero", handicap: 0, roundDate: "2026-07-01" },
      { nickname: "other", handicap: 5, roundDate: "2026-07-02" },
    ]

    const ranking = generateRanking(players)
    expect(ranking.some((item) => item.nickname === "zero")).toBe(true)
    expect(ranking[0]?.handicap).toBe(0)
  })

  it("음수 보정치를 오름차순으로 정렬한다", () => {
    const players: PlayerRecord[] = [
      { nickname: "a", handicap: 2, roundDate: "2026-07-01" },
      { nickname: "b", handicap: -1, roundDate: "2026-07-02" },
      { nickname: "c", handicap: 0, roundDate: "2026-07-03" },
    ]

    const ranking = generateRanking(players)
    expect(ranking.map((item) => item.handicap)).toEqual([-1, 0, 2])
  })

  it("동점 보정치는 입력 순서를 유지한다", () => {
    const players: PlayerRecord[] = [
      { nickname: "first", handicap: 1, roundDate: "2026-07-01" },
      { nickname: "second", handicap: 1, roundDate: "2026-07-02" },
    ]

    const ranking = generateRanking(players)
    expect(ranking.map((item) => item.nickname)).toEqual(["first", "second"])
  })

  it("이번달 랭킹 생성과 TOP5 추출이 유지된다", () => {
    const players: PlayerRecord[] = Array.from({ length: 8 }, (_, index) => ({
      nickname: `player-${index + 1}`,
      handicap: index,
      roundDate: "2026-07-01",
    }))

    const ranking = generateRanking(players)
    const top5 = takeTop(ranking, 5)

    expect(ranking).toHaveLength(8)
    expect(top5).toHaveLength(5)
    expect(top5[0]?.rank).toBe(1)
    expect(top5[4]?.rank).toBe(5)
  })
})

describe("cache protection", () => {
  it("지난달 수집 실패(빈 TOP5) 시 저장하지 않는다", async () => {
    const { canPersistLastMonthSnapshot } = await import("../ranking-cache")
    expect(canPersistLastMonthSnapshot([])).toBe(false)
  })

  it("지난달 파싱 결과 0건 비정상 시 저장하지 않는다", async () => {
    const { canPersistLastMonthSnapshot } = await import("../ranking-cache")
    expect(canPersistLastMonthSnapshot([])).toBe(false)
    expect(
      canPersistLastMonthSnapshot([
        { rank: 1, nickname: "player", handicap: 0 },
      ]),
    ).toBe(true)
  })
})

describe("month key helpers", () => {
  it("last-month API가 사용하는 monthKey 형식을 반환한다", () => {
    expect(getMonthKey(2026, 6)).toBe("2026-06")
    expect(getMonthKey(2026, 7)).toBe("2026-07")
  })
})

describe("past-month scrape policy", () => {
  it("현재월과 지난달 monthKey를 구분한다", () => {
    const july = new Date("2026-07-11T12:00:00+09:00")
    const current = getCurrentMonthDateRange(july)
    const last = getLastMonthDateRange(july)

    expect(current.monthKey).toBe("2026-07")
    expect(last.monthKey).toBe("2026-06")
    expect(current.monthKey).not.toBe(last.monthKey)
  })
})

describe("data-paths", () => {
  it("DATA_DIR 환경변수를 우선 사용한다", () => {
    const original = process.env.DATA_DIR
    const originalDb = process.env.STORE_DB_PATH
    delete process.env.STORE_DB_PATH
    process.env.DATA_DIR = "D:/tmp/gaja-data-test"

    expect(getDataDir()).toBe(path.resolve("D:/tmp/gaja-data-test"))
    expect(getStoreDbPath()).toBe(
      path.join(path.resolve("D:/tmp/gaja-data-test"), "store.db"),
    )
    expect(isPersistentVolumeConfigured()).toBe(true)

    if (original === undefined) {
      delete process.env.DATA_DIR
    } else {
      process.env.DATA_DIR = original
    }
    if (originalDb === undefined) {
      delete process.env.STORE_DB_PATH
    } else {
      process.env.STORE_DB_PATH = originalDb
    }
  })
})

it("stores only ranking fields from SG evidence", async () => {
  const { rankingEvidence } = await import("../admin-scraper")
  const page = rankingEvidence({storeMemberList: [{
    nickName: "golfer", handi: -7, realName: "Private", phone: "01000000000", extra: {email:"secret"},
  }]}, 1)
  expect(JSON.parse(page)).toEqual({pageIndex: 1, players: [{nickname:"golfer", handicap:-7}]})
})
