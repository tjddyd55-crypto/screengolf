"use client"

import { useEffect, useMemo, useState } from "react"
import type { ClubRankingPayload } from "@/lib/club-display/types"
import {
  CLUB_RANKING_PAGE_MS,
  paginateClubRanking,
  sortClubRanking,
} from "@/lib/club-display/ranking"
import CountUpNumber from "./CountUpNumber"
import styles from "./club-display.module.css"

type ClubRankingDisplayProps = {
  ranking: ClubRankingPayload | null
  stale: boolean
  now: Date | null
}

const TOP_CLASS = [styles.rankGold, styles.rankSilver, styles.rankBronze]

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
  const top3 = rows.slice(0, 3)
  const rest = paged.page.filter((row) => row.rank > 3)

  useEffect(() => {
    if (paged.pageCount <= 1) return
    const id = window.setInterval(() => {
      setPageIndex((prev) => prev + 1)
    }, CLUB_RANKING_PAGE_MS)
    return () => window.clearInterval(id)
  }, [paged.pageCount])

  return (
    <div className={styles.board}>
      <header className={styles.boardHeader}>
        <div>
          <p className={styles.boardKicker}>일산 가자 24시 스크린 골프</p>
          <h1 className={styles.boardTitle}>동호회 체크인 순위</h1>
        </div>
        <div style={{ textAlign: "right" }}>
          <div>{ranking?.month ?? ""} 월간 체크인 횟수</div>
          <div>{now ? now.toLocaleString("ko-KR") : ""}</div>
          {stale ? <span className={styles.staleBadge}>갱신 지연</span> : null}
        </div>
      </header>

      {rows.length === 0 ? (
        <div className={styles.empty}>표시할 동호회 실적이 없습니다.</div>
      ) : (
        <>
          <div className={styles.topRow}>
            {top3.map((club, index) => (
              <article
                key={club.clubKey}
                className={`${styles.topCard} ${TOP_CLASS[index]}`}
              >
                <div className={styles.topRank}>{club.rank}위</div>
                <div className={styles.topName}>{club.name}</div>
                <div className={styles.topCount}>
                  <CountUpNumber value={club.checkins} />회
                </div>
                <div>
                  목표 {club.target}회 · {club.rate}% · 남은 {club.remaining}회
                </div>
                {club.badge ? <div>{club.badge}</div> : null}
              </article>
            ))}
          </div>

          <div className={styles.list}>
            {rest.map((club) => (
              <div key={club.clubKey} className={styles.row}>
                <strong>{club.rank}위</strong>
                <span>{club.name}</span>
                <span>
                  <CountUpNumber value={club.checkins} />회
                </span>
                <div className={styles.barTrack}>
                  <div
                    className={styles.barFill}
                    style={{ width: `${Math.min(100, club.rate)}%` }}
                  />
                </div>
                <span>
                  {club.nextReward
                    ? `${club.remaining}회 남음`
                    : club.achievedRewards[0] ?? "달성"}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
