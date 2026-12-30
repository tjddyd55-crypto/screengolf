"use client"

import type { QueuedDisplayEvent } from "@/lib/club-display/events"
import styles from "./club-display.module.css"

type ClubEventOverlayProps = {
  event: QueuedDisplayEvent | null
}

export default function ClubEventOverlay({ event }: ClubEventOverlayProps) {
  if (!event) return null

  if (event.kind === "achievement") {
    return (
      <div className={styles.overlay} role="status">
        <p className={styles.overlayTitle}>축하합니다!</p>
        <p className={styles.overlayBody}>{event.clubName}</p>
        <p className={styles.overlayBody}>
          월간 체크인 {event.tierTarget ?? event.monthCheckins}회 달성!
        </p>
        <p className={styles.overlayBody}>{event.rewardName} 획득</p>
      </div>
    )
  }

  return (
    <div className={styles.overlay} role="status">
      <p className={styles.overlayTitle}>
        {event.clubName} +{event.increment}회
      </p>
      <p className={styles.overlayBody}>
        이번 달 누적 체크인 {event.monthCheckins}회!
      </p>
      {event.remainingToNext != null ? (
        <p className={styles.overlayBody}>
          다음 상품까지 {event.remainingToNext}회 남았습니다.
        </p>
      ) : null}
    </div>
  )
}
