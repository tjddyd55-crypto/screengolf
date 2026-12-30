"use client"

import { useCallback, useEffect, useState } from "react"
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

export default function AdminDisplayDevicesPage() {
  const [devices, setDevices] = useState<DeviceRow[]>([])
  const [clubApi, setClubApi] = useState<{
    configured: boolean
    useMock: boolean
    hasBaseUrl: boolean
    hasApiKey: boolean
  } | null>(null)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/display-devices", { cache: "no-store" })
    const json = (await res.json()) as {
      success?: boolean
      error?: string
      data?: { devices: DeviceRow[]; clubApi: typeof clubApi }
    }
    if (!res.ok || !json.success || !json.data) {
      setError(json.error ?? "장비 상태를 불러오지 못했습니다.")
      return
    }
    setDevices(json.data.devices)
    setClubApi(json.data.clubApi)
    setError("")
  }, [])

  useEffect(() => {
    void load()
    const id = window.setInterval(() => void load(), 10_000)
    return () => window.clearInterval(id)
  }, [load])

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
      {devices.length === 0 ? (
        <p>아직 하트비트가 없습니다. 전광판 화면이 열리면 표시됩니다.</p>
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
