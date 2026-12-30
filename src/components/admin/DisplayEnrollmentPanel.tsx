"use client"

import { FormEvent, useMemo, useState } from "react"
import styles from "../../app/admin/admin.module.css"
import { formatStoredKst } from "@/lib/club-display/timezone"
import {
  enrollmentStatusLabel,
  formatPairingCountdown,
} from "@/lib/display/enrollment-status"

export type EnrollmentRow = {
  id: string
  label: string
  unit_code: string
  status: "pending" | "approved" | "revoked"
  last_seen_at: string | null
  created_at: string
  pairing_expires_at: string | null
  client_hint: string | null
}

type DisplayEnrollmentPanelProps = {
  enrollments: EnrollmentRow[]
  nowMs: number
  onApprove: (input: {
    pairingCode: string
    unitCode: string
    label: string
  }) => Promise<void>
  onAction: (id: string, action: string, label?: string) => Promise<void>
  onPurgePending: () => Promise<void>
}

export default function DisplayEnrollmentPanel({
  enrollments,
  nowMs,
  onApprove,
  onAction,
  onPurgePending,
}: DisplayEnrollmentPanelProps) {
  const [pairingCode, setPairingCode] = useState("")
  const [unitCode, setUnitCode] = useState("display-1")
  const [label, setLabel] = useState("입구 display-1")
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState("")

  const pending = useMemo(
    () => enrollments.filter((device) => device.status === "pending"),
    [enrollments],
  )
  const others = useMemo(
    () => enrollments.filter((device) => device.status !== "pending"),
    [enrollments],
  )

  async function submitApproval(event: FormEvent) {
    event.preventDefault()
    await onApprove({ pairingCode, unitCode, label })
    setPairingCode("")
  }

  return (
    <div className={styles.panel}>
      <h3>QR 기기 등록</h3>
      <p>
        입구 PC 화면에 나온 등록 코드를 입력해야 승인됩니다. 목록만 보고 바로
        승인할 수 없습니다.
      </p>
      <form onSubmit={(event) => void submitApproval(event)}>
        <label className={styles.formLabel} htmlFor="pairing-code-input">
          입구 PC 등록 코드
        </label>
        <input
          id="pairing-code-input"
          className={styles.formInput}
          value={pairingCode}
          onChange={(event) => setPairingCode(event.target.value.toUpperCase())}
          autoComplete="off"
          spellCheck={false}
          maxLength={12}
          placeholder="예: KGF2NJYJ"
          aria-label="입구 PC 등록 코드"
        />
        <label className={styles.formLabel} htmlFor="pairing-unit-select">
          전광판
        </label>
        <select
          id="pairing-unit-select"
          className={styles.formSelect}
          value={unitCode}
          onChange={(event) => {
            const next = event.target.value
            setUnitCode(next)
            setLabel(`입구 ${next}`)
          }}
          aria-label="승인할 전광판"
        >
          <option value="display-1">display-1</option>
          <option value="display-2">display-2</option>
        </select>
        <label className={styles.formLabel} htmlFor="pairing-label-input">
          기기 이름
        </label>
        <input
          id="pairing-label-input"
          className={styles.formInput}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          aria-label="기기 이름"
        />
        <div className={styles.buttonRow} style={{ marginTop: 12 }}>
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
            코드로 승인
          </button>
        </div>
      </form>

      <h3>대기 중인 등록 요청</h3>
      <p>
        외부에서 열린 대기 요청이 많으면 입구 PC 등록이 막힐 수 있습니다. 필요하면
        대기 요청을 삭제한 뒤 입구 PC가 새 코드를 받게 하세요.
      </p>
      <div className={styles.buttonRow} style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnDanger}`}
          onClick={() => void onPurgePending()}
        >
          대기 요청 모두 삭제
        </button>
      </div>
      {pending.length === 0 ? (
        <p>대기 중인 등록 요청이 없습니다. 만료된 요청은 목록에서 사라집니다.</p>
      ) : (
        pending.map((device) => (
          <div key={device.id} className={styles.panel}>
            <h3>
              {device.label} · {device.unit_code} · {enrollmentStatusLabel(device.status)}
            </h3>
            <p>요청 시각: {formatStoredKst(device.created_at)} KST</p>
            <p>{formatPairingCountdown(device.pairing_expires_at, nowMs)}</p>
            <p>접속 힌트: {device.client_hint ?? "알 수 없는 브라우저"}</p>
            <p>전체 등록 코드는 입구 PC 화면에만 표시됩니다.</p>
            <div className={styles.buttonRow}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDanger}`}
                onClick={() => void onAction(device.id, "delete")}
              >
                삭제
              </button>
            </div>
          </div>
        ))
      )}

      <h3>등록된 기기</h3>
      {others.length === 0 ? (
        <p>승인되거나 폐기된 QR 기기가 없습니다.</p>
      ) : (
        others.map((device) => (
          <div key={device.id} className={styles.panel}>
            <h3>
              {device.label} · {device.unit_code} · {enrollmentStatusLabel(device.status)}
            </h3>
            <p>마지막 확인: {formatStoredKst(device.last_seen_at)} KST</p>
            <p>등록 시각: {formatStoredKst(device.created_at)} KST</p>
            {renameId === device.id ? (
              <div className={styles.buttonRow}>
                <input
                  className={styles.formInput}
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  aria-label="기기 이름 변경"
                />
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  onClick={() => {
                    void onAction(device.id, "rename", renameValue)
                    setRenameId(null)
                  }}
                >
                  이름 저장
                </button>
              </div>
            ) : null}
            <div className={styles.buttonRow}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => {
                  setRenameId(device.id)
                  setRenameValue(device.label)
                }}
              >
                이름 변경
              </button>
              {device.status === "approved" ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  onClick={() => void onAction(device.id, "revoke")}
                >
                  폐기
                </button>
              ) : null}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => void onAction(device.id, "reenroll")}
              >
                재등록
              </button>
            </div>
            <p>
              재등록은 기존 인증을 즉시 폐기합니다. 입구 PC에 새 등록 코드가
              나오면 위 입력란에 다시 입력해 승인하세요.
            </p>
          </div>
        ))
      )}
    </div>
  )
}
