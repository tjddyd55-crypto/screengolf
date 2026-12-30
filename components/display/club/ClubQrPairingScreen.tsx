"use client"

import styles from "./club-display.module.css"

type ClubQrPairingScreenProps = {
  pairingCode: string | null
  label: string | null
  status: string
  error: string | null
}

export default function ClubQrPairingScreen({
  pairingCode,
  label,
  status,
  error,
}: ClubQrPairingScreenProps) {
  return (
    <div className={styles.qrScreen}>
      <div>
        <h1 className={styles.brand}>일산 가자 24시 스크린 골프</h1>
        <p className={styles.qrLead}>입구 전광판 등록이 필요합니다</p>
      </div>
      <div className={styles.qrExpired}>
        <strong style={{ fontSize: "clamp(28px, 3vw, 44px)" }}>
          관리자 승인 대기
        </strong>
        <p className={styles.qrHint}>
          이 화면의 등록 코드를 관리자에게 알려 주세요. 승인 전에는 QR이 표시되지
          않습니다.
        </p>
        {label ? <p className={styles.qrHint}>{label}</p> : null}
        <p
          data-testid="pairing-code"
          style={{
            fontSize: "clamp(40px, 6vw, 84px)",
            fontWeight: 900,
            letterSpacing: "0.18em",
            color: "#f8e7b0",
            margin: "1vh 0",
          }}
        >
          {pairingCode ?? "--------"}
        </p>
        <p className={styles.qrHint}>
          상태: {status === "pending" ? "대기" : status}
        </p>
        {error ? <p className={styles.qrHint}>{error}</p> : null}
      </div>
      <div className={styles.qrFooter}>
        <div>등록이 끝나면 이 화면이 자동으로 QR 체크인으로 바뀝니다.</div>
      </div>
    </div>
  )
}
