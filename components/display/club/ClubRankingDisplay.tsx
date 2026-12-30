"use client"

import { useEffect, useMemo, useState } from "react"
import type { ClubRankingPayload, ClubRankingRow } from "@/lib/club-display/types"
import {
  CLUB_RANKING_PAGE_MS,
  paginateClubRanking,
  sortClubRanking,
} from "@/lib/club-display/ranking"
import {
  formatKstClock,
  formatKstMonthLabel,
} from "@/lib/club-display/timezone"
import CountUpNumber from "./CountUpNumber"
import styles from "./club-display.module.css"

type ClubRankingDisplayProps = {
  ranking: ClubRankingPayload | null
  stale: boolean
  now: Date | null
}

const TOP_CLASS = [styles.rankGold, styles.rankSilver, styles.rankBronze]

function rewardLabel(club: ClubRankingRow): string {
  if (club.nextReward) return `다음 상품 ${club.nextReward}`
  if (club.achievedRewards[0]) return `달성 ${club.achievedRewards[0]}`
  return "목표 달성"
}

function ClubScoreRow({
  club,
  featured,
}: {
  club: ClubRankingRow
  featured: boolean
}) {
  const tone =
    club.rank <= 3 ? TOP_CLASS[club.rank - 1] : styles.rankPlain
  return (
    <article
      className={`${styles.scoreRow} ${tone} ${featured ? styles.scoreRowFeatured : ""}`}
    >
      <div className={styles.scoreRank}>{club.rank}위</div>
      <div className={styles.scoreMain}>
        <div className={styles.scoreName}>{club.name}</div>
        <div className={styles.scoreMeta}>
          <span>목표 {club.target}회</span>
          <span>달성률 {club.rate}%</span>
          <span>남은 {club.remaining}회</span>
        </div>
        <div className={styles.barTrack}>
          <div
            className={styles.barFill}
            style={{ width: `${Math.min(100, club.rate)}%` }}
          />
        </div>
        <div className={styles.scoreReward}>
          {club.badge ? <strong>{club.badge}</strong> : null}
          <span>{rewardLabel(club)}</span>
        </div>
      </div>
      <div className={styles.scoreCount}>
        <CountUpNumber value={club.checkins} />
        <span>회</span>
      </div>
    </article>
  )
}

export default function ClubRankingDisplay({
  ranking,
  stale,
  now,
}: ClubRankingDisplayProps) {
  const [pageIndex, setPageIndex] = useState(0)
  const rows = useMemo(
    () => sortClubRanking(ranking?.clubs ?? []),
    [ranking],
  )
  const paged = paginateClubRanking(rows, pageIndex)
  const visible = rows.length <= 6 ? rows : paged.page

  useEffect(() => {
    if (rows.length <= 6 || paged.pageCount <= 1) return
    const id = window.setInterval(() => {
      setPageIndex((prev) => prev + 1)
    }, CLUB_RANKING_PAGE_MS)
    return () => window.clearInterval(id)
  }, [paged.pageCount, rows.length])

  return (
    <div className={styles.board}>
      <header className={styles.boardHeader}>
        <div>
          <p className={styles.boardKicker}>일산 가자 24시 스크린 골프</p>
          <h1 className={styles.boardTitle}>동호회 체크인 순위</h1>
        </div>
        <div className={styles.boardClock}>
          <div>{formatKstMonthLabel(ranking?.month)} 월간 체크인 횟수</div>
          <div>{now ? formatKstClock(now) : ""}</div>
          {ranking?.updatedAt ? (
            <div>마지막 갱신 {formatKstClock(ranking.updatedAt)}</div>
          ) : null}
          {stale ? <span className={styles.staleBadge}>갱신 지연</span> : null}
        </div>
      </header>

      {rows.length === 0 ? (
        <div className={styles.empty}>표시할 동호회 실적이 없습니다.</div>
      ) : (
        <div
          className={`${styles.scoreList} ${visible.length >= 5 ? styles.scoreListCompact : ""}`}
          data-count={visible.length}
          style={{ gridTemplateRows: `repeat(${visible.length}, minmax(0, 1fr))` }}
        >
          {visible.map((club) => (
            <ClubScoreRow
              key={club.clubKey}
              club={club}
              featured={club.rank <= 3}
            />
          ))}
        </div>
      )}
    </div>
  )
}
