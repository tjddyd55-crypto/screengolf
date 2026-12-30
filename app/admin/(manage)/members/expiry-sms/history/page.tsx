"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import styles from "../../../../admin.module.css"

type LogRow = {
  id: number
  send_id: number | null
  created_at: string
  member_name: string | null
  phone: string | null
  plan_name: string | null
  expiry_date: string | null
  rule_name: string | null
  message_body: string | null
  message_type: string | null
  status: string
  error_message: string | null
}

const STATUS_LABEL: Record<string, string> = {
  sent: "성공",
  failed: "실패",
  excluded: "제외",
  unknown: "확인 필요",
  pending: "처리 중",
  test: "테스트",
}

export default function MemberExpirySmsHistoryPage() {
  const [status, setStatus] = useState("all")
  const [rows, setRows] = useState<LogRow[]>([])
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [pendingResend, setPendingResend] = useState<LogRow | null>(null)

  async function load(nextStatus: string = status) {
    const res = await fetch(
      `/api/admin/member-expiry-sms/history?status=${encodeURIComponent(nextStatus)}`,
    )
    const json = (await res.json()) as {
      success?: boolean
      error?: string
      data?: LogRow[]
    }
    if (!res.ok || !json.success) {
      setError(json.error ?? "발송 내역을 불러오지 못했습니다.")
      return
    }
    setRows(json.data ?? [])
    setError("")
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetch(
        `/api/admin/member-expiry-sms/history?status=${encodeURIComponent(status)}`,
      )
        .then((res) => res.json())
        .then((json: { success?: boolean; error?: string; data?: LogRow[] }) => {
          if (!json.success) {
            setError(json.error ?? "발송 내역을 불러오지 못했습니다.")
            return
          }
          setRows(json.data ?? [])
          setError("")
        })
        .catch(() => setError("발송 내역을 불러오지 못했습니다."))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [status])

  async function confirmResend() {
    if (!pendingResend?.send_id) return
    const sendId = pendingResend.send_id
    setPendingResend(null)
    const res = await fetch("/api/admin/member-expiry-sms/resend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sendId, confirmed: true }),
    })
    const json = (await res.json()) as { success?: boolean; error?: string }
    if (!res.ok || !json.success) {
      setError(json.error ?? "재발송에 실패했습니다.")
      return
    }
    setMessage("재발송을 처리했습니다.")
    await load()
  }

  return (
    <>
      <Link href="/admin/members" className={styles.backLink}>
        ← 회원관리
      </Link>
      <h2 className={styles.pageTitle}>만기 자동문자 발송 내역</h2>
      <div className={styles.formGroup}>
        <select
          className={styles.formSelect}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="발송 내역 필터"
        >
          <option value="all">전체</option>
          <option value="sent">성공</option>
          <option value="failed">실패</option>
          <option value="excluded">제외</option>
          <option value="unknown">확인 필요</option>
          <option value="test">테스트</option>
        </select>
      </div>
      {message ? (
        <div className={`${styles.message} ${styles.messageSuccess}`}>{message}</div>
      ) : null}
      {error ? (
        <div className={`${styles.message} ${styles.messageError}`}>{error}</div>
      ) : null}

      <div className={styles.expirySmsHistoryList}>
        {rows.length === 0 ? (
          <div className={styles.panel}>발송 내역이 없습니다.</div>
        ) : (
          rows.map((row) => {
            const canResend =
              Boolean(row.send_id) &&
              (row.status === "failed" || row.status === "unknown")
            return (
              <article key={row.id} className={styles.expirySmsHistoryCard}>
                <div className={styles.expirySmsHistoryTop}>
                  <strong>{row.member_name ?? "-"}</strong>
                  <span>
                    {row.status === "excluded" &&
                    row.error_message?.includes("이월")
                      ? "제외/이월 불가"
                      : (STATUS_LABEL[row.status] ?? row.status)}
                  </span>
                </div>
                <p>
                  {row.created_at} · {row.phone ?? "-"} · {row.plan_name ?? "-"} ·
                  만기 {row.expiry_date ?? "-"}
                </p>
                <p>
                  규칙: {row.rule_name ?? "-"} · 유형: {row.message_type ?? "-"}
                </p>
                {row.message_body ? (
                  <pre className={styles.expirySmsHistoryBody}>{row.message_body}</pre>
                ) : null}
                {row.error_message ? <p>사유: {row.error_message}</p> : null}
                {canResend ? (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => setPendingResend(row)}
                  >
                    확인 후 재발송
                  </button>
                ) : null}
              </article>
            )
          })
        )}
      </div>

      {pendingResend ? (
        <div className={styles.modalOverlay}>
          <div className={styles.modal}>
            <h3 className={styles.modalTitle}>재발송 확인</h3>
            {pendingResend.status === "unknown" ? (
              <p>
                이 건은 확인 필요 상태입니다. 원래 문자가 이미 도착했을 수 있습니다.
                알리고 발송 결과를 확인한 뒤에만 재발송하세요.
              </p>
            ) : (
              <p>실패한 이 건만 관리자 확인 후 다시 보냅니다.</p>
            )}
            <div className={styles.buttonRow}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={() => void confirmResend()}
              >
                확인하고 재발송
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => setPendingResend(null)}
              >
                취소
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
