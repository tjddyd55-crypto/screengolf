"use client"

import { useEffect, useMemo, useState } from "react"
import QRCode from "qrcode"
import styles from "./club-display.module.css"

export type ClubQrView = {
  checkinUrl: string
  expiresAt: string
  ttlSeconds: number
}

type ClubQrDisplayProps = {
  qr: ClubQrView | null
  stale: boolean
  now: Date | null
  refreshFailed: boolean
}

function formatClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export default function ClubQrDisplay({
  qr,
  stale,
  now,
  refreshFailed,
}: ClubQrDisplayProps) {
  const [qrImage, setQrImage] = useState<string>("")
  const [drift, setDrift] = useState({ x: 0, y: 0 })

  const expiresAtMs = qr ? Date.parse(qr.expiresAt) : NaN
  const remainingSec =
    now && Number.isFinite(expiresAtMs)
      ? Math.max(0, Math.ceil((expiresAtMs - now.getTime()) / 1000))
      : 0
  const expired = !qr || remainingSec <= 0 || refreshFailed

  useEffect(() => {
    if (!qr || expired) return
    let cancelled = false
    QRCode.toDataURL(qr.checkinUrl, {
      margin: 2,
      width: 640,
      color: { dark: "#07111f", light: "#ffffff" },
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (!cancelled) setQrImage(url)
      })
      .catch(() => {
        if (!cancelled) setQrImage("")
      })
    return () => {
      cancelled = true
    }
  }, [qr, expired])

  useEffect(() => {
    const id = window.setInterval(() => {
      setDrift({
        x: Math.round((Math.random() - 0.5) * 10),
        y: Math.round((Math.random() - 0.5) * 8),
      })
    }, 45_000)
    return () => window.clearInterval(id)
  }, [])

  const countdownLabel = useMemo(() => {
    if (expired) return "QR 사용 중지"
    return `QR 갱신까지 ${remainingSec}초`
  }, [expired, remainingSec])

  return (
    <div
      className={styles.qrScreen}
      style={{ transform: `translate(${drift.x}px, ${drift.y}px)` }}
    >
      <div>
        <h1 className={styles.brand}>일산 가자 24시 스크린 골프</h1>
        <p className={styles.qrLead}>방문하셨다면 QR 체크인!</p>
      </div>

      <div className={styles.qrStage}>
        {expired || !qrImage || !qr ? (
          <div className={styles.qrExpired}>
            <strong style={{ fontSize: "clamp(28px, 3vw, 44px)" }}>
              잠시 후 다시 시도해 주세요
            </strong>
            <p className={styles.qrHint}>
              QR을 새로 불러오는 중입니다. 만료된 QR은 표시하지 않습니다.
            </p>
          </div>
        ) : (
          <div className={styles.qrFrame}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrImage} alt="체크인 QR" />
          </div>
        )}
        <p className={styles.qrHint}>스마트폰 카메라로 QR을 스캔해 주세요.</p>
        <div className={styles.qrMeta}>
          <span>{now ? formatClock(now) : ""}</span>
          <span>{countdownLabel}</span>
          {stale ? <span className={styles.staleBadge}>갱신 지연</span> : null}
        </div>
      </div>

      <div className={styles.qrFooter}>
        <div>회원가입 후 체크인하면 동호회 실적이 쌓입니다.</div>
        <div>무료 음료 또는 과자 혜택과 동호회 상품 이벤트를 확인해 보세요.</div>
      </div>
    </div>
  )
}
