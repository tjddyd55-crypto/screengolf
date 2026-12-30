"use client"

import { FormEvent, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import styles from "../../admin.module.css"

type DeviceRow = {
  device_id: string
  unit_code: string
  screen: string | null
  mode: string | null
  last_data_at: string | null
  last_heartbeat_at: string
  last_error: string | null
  reconnecting: boolean
  online: boolean
  monitorPowerKnown: boolean
  monitorPowerLabel: string
}

type EnrollmentRow = {
  id: string
  label: string
  unit_code: string
  status: "pending" | "approved" | "revoked"
  last_seen_at: string | null
  created_at: string
}

export default function AdminDisplayDevicesPage() {
  const [devices, setDevices] = useState<DeviceRow[]>([])
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([])
  const [clubApi, setClubApi] = useState<{
    configured: boolean
    useMock: boolean
    hasBaseUrl: boolean
    hasApiKey: boolean
  } | null>(null)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [password, setPassword] = useState("")
  const [needsLogin, setNeedsLogin] = useState(false)
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState("")

  const load = useCallback(async () => {
    const [statusRes, enrollRes] = await Promise.all([
      fetch("/api/admin/display-devices", { cache: "no-store" }),
      fetch("/api/admin/display-enrollments", { cache: "no-store" }),
    ])
    const statusJson = (await statusRes.json()) as {
      success?: boolean
      error?: string
      data?: { devices: DeviceRow[]; clubApi: typeof clubApi }
    }
    if (statusRes.ok && statusJson.success && statusJson.data) {
      setDevices(statusJson.data.devices)
      setClubApi(statusJson.data.clubApi)
    }

    if (enrollRes.status === 401) {
      setNeedsLogin(true)
      return
    }
    const enrollJson = (await enrollRes.json()) as {
      success?: boolean
      error?: string
      data?: { devices: EnrollmentRow[] }
    }
    if (!enrollRes.ok || !enrollJson.success || !enrollJson.data) {
      setError(enrollJson.error ?? "등록 기기 목록을 불러오지 못했습니다.")
      return
    }
    setNeedsLogin(false)
    setEnrollments(enrollJson.data.devices)
    setError("")
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load()
    }, 0)
    const id = window.setInterval(() => void load(), 10_000)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(id)
    }
  }, [load])

  async function login(event: FormEvent) {
    event.preventDefault()
    const res = await fetch("/api/admin/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    })
    const json = (await res.json()) as { success?: boolean; error?: string }
    if (!res.ok || !json.success) {
      setError(json.error ?? "로그인에 실패했습니다.")
      return
    }
    setPassword("")
    setNeedsLogin(false)
    await load()
  }

  async function runAction(id: string, action: string, label?: string) {
    const res = await fetch(`/api/admin/display-enrollments/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, label }),
    })
    const json = (await res.json()) as { success?: boolean; error?: string }
    if (!res.ok || !json.success) {
      setError(json.error ?? "처리에 실패했습니다.")
      return
    }
    setMessage("기기 상태를 변경했습니다.")
    await load()
  }

  async function sendCommand(deviceId: string, type: "refresh" | "rotate_qr") {
    const res = await fetch(
      `/api/admin/display-devices/${encodeURIComponent(deviceId)}/command`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      },
    )
    const json = (await res.json()) as { success?: boolean; error?: string }
    if (!res.ok || !json.success) {
      setError(json.error ?? "명령 전송에 실패했습니다.")
      return
    }
    setMessage(type === "rotate_qr" ? "QR 강제 갱신을 요청했습니다." : "화면 새로고침을 요청했습니다.")
  }

  return (
    <>
      <Link href="/admin" className={styles.backLink}>
        ← 관리자 홈
      </Link>
      <div className={styles.pageHeader}>
        <h2 className={styles.pageTitle}>전광판 장비 상태</h2>
      </div>
      <p>
        온라인/오프라인은 화면 프로그램의 마지막 통신 기준입니다. 실제 모니터
        전원 상태는 확인할 수 없습니다.
      </p>
      {clubApi ? (
        <p>
          동호회 API: {clubApi.configured ? "설정됨" : "미설정"}
          {clubApi.useMock ? " · 로컬 목 데이터" : ""}
        </p>
      ) : null}
      {message ? <p>{message}</p> : null}
      {error ? <p className={styles.formError}>{error}</p> : null}

      {needsLogin ? (
        <form className={styles.panel} onSubmit={(event) => void login(event)}>
          <h3>관리자 확인</h3>
          <p>QR 기기 승인·폐기는 관리자 비밀번호가 필요합니다.</p>
          <input
            className={styles.formInput}
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-label="관리자 비밀번호"
          />
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
            확인
          </button>
        </form>
      ) : (
        <div className={styles.panel}>
          <h3>QR 기기 등록</h3>
          {enrollments.length === 0 ? (
            <p>대기 중이거나 승인된 QR 기기가 없습니다.</p>
          ) : (
            enrollments.map((device) => (
              <div key={device.id} className={styles.panel}>
                <h3>
                  {device.label} · {device.unit_code} · {device.status}
                </h3>
                <p>마지막 확인: {device.last_seen_at ?? "-"}</p>
                {renameId === device.id ? (
                  <div className={styles.buttonRow}>
                    <input
                      className={styles.formInput}
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                    />
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      onClick={() => {
                        void runAction(device.id, "rename", renameValue)
                        setRenameId(null)
                      }}
                    >
                      이름 저장
                    </button>
                  </div>
                ) : null}
                <div className={styles.buttonRow}>
                  {device.status === "pending" ? (
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      onClick={() => void runAction(device.id, "approve")}
                    >
                      승인
                    </button>
                  ) : null}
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
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnDanger}`}
                    onClick={() => void runAction(device.id, "revoke")}
                  >
                    폐기
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => void runAction(device.id, "reenroll")}
                  >
                    재등록
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {devices.length === 0 ? (
        <p>아직 하트비트가 없습니다. 승인된 전광판이 열리면 표시됩니다.</p>
      ) : (
        devices.map((device) => (
          <div key={device.device_id} className={styles.panel}>
            <h3>
              {device.unit_code} · {device.online ? "온라인" : "오프라인"}
              {device.reconnecting ? " · 재연결 중" : ""}
            </h3>
            <p>현재 송출 화면: {device.mode ?? "-"}</p>
            <p>마지막 서버 통신: {device.last_heartbeat_at}</p>
            <p>마지막 데이터 갱신: {device.last_data_at ?? "-"}</p>
            <p>{device.monitorPowerLabel}</p>
            {device.last_error ? <p>장애: {device.last_error}</p> : null}
            <div className={styles.buttonRow}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => void sendCommand(device.device_id, "refresh")}
              >
                원격 새로고침
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => void sendCommand(device.device_id, "rotate_qr")}
              >
                QR 강제 갱신
              </button>
            </div>
          </div>
        ))
      )}
    </>
  )
}
