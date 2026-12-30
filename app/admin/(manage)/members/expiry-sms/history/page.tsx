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

  async function resend(sendId: number) {
    if (!window.confirm("관리자 확인 후 이 건만 재발송합니다. 계속할까요?")) return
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
      <div className={`${styles.panel} ${styles.tableWrap}`}>
        <table className={`${styles.table} ${styles.expirySmsTable}`}>
          <thead>
            <tr>
              <th>일시</th>
              <th>회원명</th>
              <th>연락처</th>
              <th>요금제</th>
              <th>만기일</th>
              <th>규칙</th>
              <th>내용</th>
              <th>유형</th>
              <th>상태</th>
              <th>사유</th>
              <th>재발송</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11}>발송 내역이 없습니다.</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="일시">{row.created_at}</td>
                  <td data-label="회원명">{row.member_name ?? "-"}</td>
                  <td data-label="연락처">{row.phone ?? "-"}</td>
                  <td data-label="요금제">{row.plan_name ?? "-"}</td>
                  <td data-label="만기일">{row.expiry_date ?? "-"}</td>
                  <td data-label="규칙">{row.rule_name ?? "-"}</td>
                  <td data-label="내용">{row.message_body ?? "-"}</td>
                  <td data-label="유형">{row.message_type ?? "-"}</td>
                  <td data-label="상태">{STATUS_LABEL[row.status] ?? row.status}</td>
                  <td data-label="사유">{row.error_message ?? "-"}</td>
                  <td data-label="재발송">
                    {row.send_id &&
                    (row.status === "failed" || row.status === "unknown") ? (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSecondary}`}
                        onClick={() => void resend(row.send_id!)}
                      >
                        확인 후 재발송
                      </button>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
