"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import styles from "../../../admin.module.css"
import SmsSubNav from "../SmsSubNav"
import { mapStoreSmsCampaignStatusLabel } from "@/lib/store-sms/store-sms-campaign-ui"

type Campaign = {
  id: number
  title: string
  send_mode: string
  scheduled_at: string | null
  started_at: string | null
  completed_at: string | null
  success_count: number
  failed_count: number
  excluded_recipients: number
  status: string
}

type ExpiryLog = {
  id: number
  created_at: string
  member_name: string | null
  phone: string | null
  rule_name: string | null
  status: string
  message_type: string | null
}

export default function AdminSmsHistoryPage() {
  const [rows, setRows] = useState<Campaign[]>([])
  const [expiryRows, setExpiryRows] = useState<ExpiryLog[]>([])
  const [source, setSource] = useState<"campaign" | "expiry">("campaign")
  const [error, setError] = useState("")

  useEffect(() => {
    fetch("/api/admin/store-sms/campaigns?view=history")
      .then((res) => res.json())
      .then((json) => {
        if (!json.success) {
          setError(json.error ?? "이력 조회 실패")
          return
        }
        setRows(json.data ?? [])
      })
      .catch(() => setError("이력 조회 실패"))

    fetch("/api/admin/member-expiry-sms/history")
      .then((res) => res.json())
      .then((json) => {
        if (json.success) setExpiryRows(json.data ?? [])
      })
      .catch(() => undefined)
  }, [])

  return (
    <>
      <Link href="/admin/sms" className={styles.backLink}>
        ← 문자 발송
      </Link>
      <SmsSubNav active="/admin/sms/history" />
      <h2 className={styles.pageTitle}>발송 이력</h2>
      <div className={styles.buttonRow} style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={`${styles.btn} ${source === "campaign" ? styles.btnPrimary : styles.btnSecondary}`}
          onClick={() => setSource("campaign")}
        >
          일반/예약/단체문자
        </button>
        <button
          type="button"
          className={`${styles.btn} ${source === "expiry" ? styles.btnPrimary : styles.btnSecondary}`}
          onClick={() => setSource("expiry")}
        >
          만기 자동문자
        </button>
      </div>
      {error ? (
        <div className={`${styles.message} ${styles.messageError}`}>{error}</div>
      ) : null}
      {source === "expiry" ? (
        <div className={`${styles.panel} ${styles.tableWrap}`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>일시</th>
                <th>회원명</th>
                <th>연락처</th>
                <th>규칙</th>
                <th>유형</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {expiryRows.length === 0 ? (
                <tr>
                  <td colSpan={6}>만기 자동문자 이력이 없습니다.</td>
                </tr>
              ) : (
                expiryRows.map((row) => (
                  <tr key={row.id}>
                    <td data-label="일시">{row.created_at}</td>
                    <td data-label="회원명">{row.member_name ?? "-"}</td>
                    <td data-label="연락처">{row.phone ?? "-"}</td>
                    <td data-label="규칙">{row.rule_name ?? "-"}</td>
                    <td data-label="유형">{row.message_type ?? "-"}</td>
                    <td data-label="상태">
                      {{
                        sent: "성공",
                        failed: "실패",
                        excluded: "제외",
                        unknown: "확인 필요",
                        pending: "처리 중",
                        test: "테스트",
                      }[row.status] ?? row.status}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
      <div className={`${styles.panel} ${styles.tableWrap}`}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>제목</th>
              <th>발송 방식</th>
              <th>예약/실행 시각</th>
              <th>성공</th>
              <th>실패</th>
              <th>제외</th>
              <th>상태</th>
              <th>상세</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8}>이력이 없습니다.</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="제목">{row.title}</td>
                  <td data-label="발송 방식">{row.send_mode}</td>
                  <td data-label="예약/실행 시각">
                    {row.completed_at ?? row.started_at ?? row.scheduled_at ?? "-"}
                  </td>
                  <td className={styles.desktopCol} data-label="성공">
                    {row.success_count}
                  </td>
                  <td className={styles.desktopCol} data-label="실패">
                    {row.failed_count}
                  </td>
                  <td className={styles.desktopCol} data-label="제외">
                    {row.excluded_recipients}
                  </td>
                  <td data-label="상태">
                    {
                      mapStoreSmsCampaignStatusLabel(
                        row.status,
                        row.send_mode,
                      ).label
                    }
                  </td>
                  <td data-label="상세">
                    <Link href={`/admin/sms/${row.id}`} className={styles.btnLink}>
                      보기
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      )}
    </>
  )
}
