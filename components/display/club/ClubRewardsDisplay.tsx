"use client"

import type { ClubRewardsPayload } from "@/lib/club-display/types"
import {
  formatKstClock,
  formatKstMonthLabel,
} from "@/lib/club-display/timezone"
import styles from "./club-display.module.css"

type ClubRewardsDisplayProps = {
  rewards: ClubRewardsPayload | null
  stale: boolean
  now: Date | null
}

export default function ClubRewardsDisplay({
  rewards,
  stale,
  now,
}: ClubRewardsDisplayProps) {
  const event = rewards?.events[0]
  const achieved = rewards?.achievedClubs ?? []

  return (
    <div className={styles.board}>
      <header className={styles.boardHeader}>
        <div>
          <p className={styles.boardKicker}>일산 가자 24시 스크린 골프</p>
          <h1 className={styles.boardTitle}>동호회 상품 달성 현황</h1>
        </div>
        <div className={styles.boardClock}>
          <div>{formatKstMonthLabel(rewards?.month)}</div>
          <div>{now ? formatKstClock(now) : ""}</div>
          {stale ? <span className={styles.staleBadge}>갱신 지연</span> : null}
        </div>
      </header>

      {!event && achieved.length === 0 ? (
        <div className={styles.empty}>공개된 상품 이벤트가 없습니다.</div>
      ) : (
        <div className={styles.rewardsGrid}>
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>{event?.title ?? "이달의 상품"}</h2>
            <div className={styles.tierList}>
              {(event?.tiers ?? []).map((tier) => (
                <div
                  key={`${tier.target}-${tier.rewardName}`}
                  className={styles.tierRow}
                >
                  <span>월간 체크인 {tier.target}회</span>
                  <strong>
                    {tier.rewardName}
                    {tier.quantity > 1 ? ` × ${tier.quantity}` : ""}
                  </strong>
                </div>
              ))}
            </div>
          </section>
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>목표 달성 동호회</h2>
            {achieved.length === 0 ? (
              <p className={styles.panelEmpty}>아직 달성 동호회가 없습니다.</p>
            ) : (
              <div className={styles.tierList}>
                {achieved.map((club) => (
                  <div
                    key={`${club.clubKey}-${club.tierTarget}`}
                    className={styles.tierRow}
                  >
                    <span>{club.name}</span>
                    <strong>
                      {club.tierTarget}회 · {club.rewardName}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
