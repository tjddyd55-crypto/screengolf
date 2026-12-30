"use client"

import { use, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import styles from "../../../admin.module.css"
import { DISPLAY_MODE_LABELS, type DisplayMode } from "@/lib/admin/constants"

type SceneOption = {
  id: number
  name: string
  mode: DisplayMode
}

type RotationItem = {
  sceneId: number
  enabled: boolean
  durationSec: number
}

type PageProps = {
  params: Promise<{ unitCode: string }>
}

export default function AdminDisplayRotationPage({ params }: PageProps) {
  const { unitCode } = use(params)
  const api = `/api/admin/display-units/${encodeURIComponent(unitCode)}/rotation`
  const [scenes, setScenes] = useState<SceneOption[]>([])
  const [enabled, setEnabled] = useState(false)
  const [loopEnabled, setLoopEnabled] = useState(true)
  const [skipEmpty, setSkipEmpty] = useState(true)
  const [emergencyNoticePriority, setEmergencyNoticePriority] = useState(true)
  const [items, setItems] = useState<RotationItem[]>([])
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    const res = await fetch(api, { cache: "no-store" })
    const json = (await res.json()) as {
      success?: boolean
      error?: string
      data?: {
        settings: {
          enabled: boolean
          loop_enabled: boolean
          skip_empty: boolean
          emergency_notice_priority: boolean
        }
        items: Array<{
          scene_id: number
          enabled: boolean
          duration_sec: number
        }>
        scenes: SceneOption[]
      }
    }
    if (!res.ok || !json.success || !json.data) {
      setError(json.error ?? "순환 설정을 불러오지 못했습니다.")
      return
    }
    setScenes(json.data.scenes)
    setEnabled(json.data.settings.enabled)
    setLoopEnabled(json.data.settings.loop_enabled)
    setSkipEmpty(json.data.settings.skip_empty)
    setEmergencyNoticePriority(json.data.settings.emergency_notice_priority)
    setItems(
      json.data.items.map((item) => ({
        sceneId: item.scene_id,
        enabled: item.enabled,
        durationSec: item.duration_sec,
      })),
    )
    setError("")
  }, [api])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  function addScene(sceneId: number) {
    if (items.some((item) => item.sceneId === sceneId)) return
    setItems((prev) => [...prev, { sceneId, enabled: true, durationSec: 15 }])
  }

  function move(index: number, delta: number) {
    const next = [...items]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    const current = next[index]!
    next[index] = next[target]!
    next[target] = current
    setItems(next)
  }

  async function save(applyNow: boolean) {
    setMessage("")
    setError("")
    const res = await fetch(api, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: applyNow ? true : enabled,
        loopEnabled,
        skipEmpty,
        emergencyNoticePriority,
        items,
      }),
    })
    const json = (await res.json()) as { success?: boolean; error?: string }
    if (!res.ok || !json.success) {
      setError(json.error ?? "저장에 실패했습니다.")
      return
    }
    if (applyNow) {
      await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "apply" }),
      })
    }
    setMessage(applyNow ? "자동 순환을 즉시 송출했습니다." : "순환 설정을 저장했습니다.")
    await load()
  }

  async function restore() {
    const res = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore" }),
    })
    const json = (await res.json()) as { success?: boolean; error?: string }
    if (!res.ok || !json.success) {
      setError(json.error ?? "복구에 실패했습니다.")
      return
    }
    setMessage("기존 화면으로 복구했습니다.")
    await load()
  }

  async function ensureClubScenes() {
    const needed: Array<{ name: string; mode: DisplayMode }> = [
      { name: "동호회 QR 체크인", mode: "club_qr" },
      { name: "동호회 체크인 순위", mode: "club_ranking" },
      { name: "동호회 상품 달성", mode: "club_rewards" },
    ]
    for (const scene of needed) {
      if (scenes.some((item) => item.mode === scene.mode)) continue
      await fetch(
        `/api/admin/display-units/${encodeURIComponent(unitCode)}/scenes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(scene),
        },
      )
    }
    setMessage("동호회 Scene을 준비했습니다. 현재 송출 화면은 바꾸지 않았습니다.")
    await load()
  }

  return (
    <>
      <Link href={`/admin/display-scenes/${encodeURIComponent(unitCode)}`} className={styles.backLink}>
        ← Scene 관리
      </Link>
      <div className={styles.pageHeader}>
        <h2 className={styles.pageTitle}>자동 순환 · {unitCode}</h2>
      </div>
      <p>
        1번 모니터는 QR 고정 송출을 기본으로 제안합니다. 2번 모니터는 자동 순환을
        기본으로 제안합니다. 저장하거나 즉시 송출하기 전에는 현재 운영 화면이
        바뀌지 않습니다.
      </p>
      {message ? <p>{message}</p> : null}
      {error ? <p className={styles.formError}>{error}</p> : null}

      <div className={styles.panel}>
        <label className={styles.radioLabel}>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          자동 순환 사용
        </label>
        <label className={styles.radioLabel}>
          <input
            type="checkbox"
            checked={loopEnabled}
            onChange={(e) => setLoopEnabled(e.target.checked)}
          />
          자동 반복
        </label>
        <label className={styles.radioLabel}>
          <input
            type="checkbox"
            checked={skipEmpty}
            onChange={(e) => setSkipEmpty(e.target.checked)}
          />
          데이터 없는 화면 건너뛰기
        </label>
        <label className={styles.radioLabel}>
          <input
            type="checkbox"
            checked={emergencyNoticePriority}
            onChange={(e) => setEmergencyNoticePriority(e.target.checked)}
          />
          긴급 공지 우선 송출
        </label>
      </div>

      <div className={styles.panel}>
        <h3>순환 목록</h3>
        {items.map((item, index) => {
          const scene = scenes.find((row) => row.id === item.sceneId)
          return (
            <div key={item.sceneId} className={styles.buttonRow}>
              <label className={styles.radioLabel}>
                <input
                  type="checkbox"
                  checked={item.enabled}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row) =>
                        row.sceneId === item.sceneId
                          ? { ...row, enabled: e.target.checked }
                          : row,
                      ),
                    )
                  }
                />
                {scene?.name ?? item.sceneId} ·{" "}
                {scene ? DISPLAY_MODE_LABELS[scene.mode] : ""}
              </label>
              <input
                type="number"
                min={5}
                max={300}
                className={styles.formInput}
                value={item.durationSec}
                onChange={(e) =>
                  setItems((prev) =>
                    prev.map((row) =>
                      row.sceneId === item.sceneId
                        ? { ...row, durationSec: Number(e.target.value) }
                        : row,
                    ),
                  )
                }
              />
              <button type="button" className={styles.btn} onClick={() => move(index, -1)}>
                위로
              </button>
              <button type="button" className={styles.btn} onClick={() => move(index, 1)}>
                아래로
              </button>
            </div>
          )
        })}
        <div className={styles.formGroup}>
          <label className={styles.formLabel}>Scene 추가</label>
          <select
            className={styles.formSelect}
            defaultValue=""
            onChange={(e) => {
              const id = Number(e.target.value)
              if (id) addScene(id)
              e.target.value = ""
            }}
          >
            <option value="">Scene 선택</option>
            {scenes.map((scene) => (
              <option key={scene.id} value={scene.id}>
                {scene.name} ({DISPLAY_MODE_LABELS[scene.mode]})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={styles.buttonRow}>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => void ensureClubScenes()}>
          동호회 Scene 준비
        </button>
        <Link
          href={
            unitCode === "display-1"
              ? "/store/monthly-ranking-display"
              : unitCode === "display-2"
                ? "/store/monthly-ranking-display-2"
                : `/store/display/${encodeURIComponent(unitCode)}`
          }
          target="_blank"
          className={`${styles.btn} ${styles.btnSecondary}`}
        >
          미리보기
        </Link>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => void save(false)}>
          설정 저장
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => void save(true)}>
          즉시 송출
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={() => void restore()}>
          기존 화면으로 복구
        </button>
      </div>
    </>
  )
}
