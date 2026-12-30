"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import styles from "../../../../admin.module.css"

type Range = "today" | "tomorrow" | "week"

type Item = {
  member_id: number
  member_name: string
  phone: string | null
  plan_name: string | null
  expiry_date: string
  rule_name: string
  scheduled_at: string
  preview: string | null
  preview_error: string | null
}

export default function MemberExpirySmsUpcomingPage() {
  const [range, setRange] = useState<Range>("today")
  const [counts, setCounts] = useState({ today: 0, tomorrow: 0, week: 0 })
  const [items, setItems] = useState<Item[]>([])
  const [error, setError] = useState("")

  async function load(nextRange: Range = range) {
    const res = await fetch(
      `/api/admin/member-expiry-sms/upcoming?range=${nextRange}`,
    )
    const json = (await res.json()) as {
      success?: boolean
      error?: string
      data?: { counts: typeof counts; items: Item[] }
    }
    if (!res.ok || !json.success || !json.data) {
      setError(json.error ?? "발송 예정을 불러오지 못했습니다.")
      return
    }
    setCounts(json.data.counts)
    setItems(json.data.items)
    setError("")
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetch(`/api/admin/member-expiry-sms/upcoming?range=${range}`)
        .then((res) => res.json())
        .then(
          (json: {
            success?: boolean
            error?: string
            data?: { counts: typeof counts; items: Item[] }
          }) => {
            if (!json.success || !json.data) {
              setError(json.error ?? "발송 예정을 불러오지 못했습니다.")
              return
            }
            setCounts(json.data.counts)
            setItems(json.data.items)
            setError("")
          },
        )
        .catch(() => setError("발송 예정을 불러오지 못했습니다."))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [range])

  async function excludeMember(memberId: number) {
    if (!window.confirm("이 회원을 만기 자동문자 수신에서 제외할까요?")) return
    await fetch("/api/admin/member-expiry-sms/upcoming", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId, optOut: true }),
    })
    await load()
  }

  return (
    <>
      <Link href="/admin/members" className={styles.backLink}>
        ← 회원관리
      </Link>
      <h2 className={styles.pageTitle}>발송 예정</h2>
      <p className={styles.formHint}>
        자동 발송은 허용 시간(기본 09:00–20:00 KST) 안에서만 동작합니다. 규칙
        시각이 지났고 아직 허용 시간 안이면, 오늘 대상은 다음 스케줄러 주기(약
        1분)에 한 번만 발송됩니다. 허용 시간이 끝난 뒤 켜거나 서버가 멈춰 당일
        발송을 못 한 대상은 다음 날 허용 시작 시각에 한 번만 이월합니다. 이월
        시 문구가 더 이상 맞지 않으면 보내지 않고 제외/이월 불가로 남깁니다.
      </p>
      <div className={styles.buttonRow} style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={`${styles.btn} ${range === "today" ? styles.btnPrimary : styles.btnSecondary}`}
          onClick={() => setRange("today")}
        >
          오늘 {counts.today}명
        </button>
        <button
          type="button"
          className={`${styles.btn} ${range === "tomorrow" ? styles.btnPrimary : styles.btnSecondary}`}
          onClick={() => setRange("tomorrow")}
        >
          내일 {counts.tomorrow}명
        </button>
        <button
          type="button"
          className={`${styles.btn} ${range === "week" ? styles.btnPrimary : styles.btnSecondary}`}
          onClick={() => setRange("week")}
        >
          향후 7일 {counts.week}명
        </button>
      </div>
      {error ? (
        <div className={`${styles.message} ${styles.messageError}`}>{error}</div>
      ) : null}
      <div className={`${styles.panel} ${styles.tableWrap}`}>
        <table className={`${styles.table} ${styles.expirySmsTable}`}>
          <thead>
            <tr>
              <th>회원명</th>
              <th>연락처</th>
              <th>요금제</th>
              <th>만기일</th>
              <th>발송 예정</th>
              <th>미리보기</th>
              <th>제외</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={7}>발송 예정 회원이 없습니다.</td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={`${item.member_id}-${item.rule_name}-${item.scheduled_at}`}>
                  <td data-label="회원명">{item.member_name}</td>
                  <td data-label="연락처">{item.phone ?? "-"}</td>
                  <td data-label="요금제">{item.plan_name ?? "-"}</td>
                  <td data-label="만기일">{item.expiry_date}</td>
                  <td data-label="발송 예정">{item.scheduled_at}</td>
                  <td data-label="미리보기">
                    {item.preview ?? item.preview_error ?? "-"}
                  </td>
                  <td data-label="제외">
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnSecondary}`}
                      onClick={() => void excludeMember(item.member_id)}
                    >
                      수신 제외
                    </button>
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
