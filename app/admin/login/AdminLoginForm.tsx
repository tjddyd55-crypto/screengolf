"use client"

import { FormEvent, useState } from "react"
import { useRouter } from "next/navigation"
import styles from "../admin.module.css"

export default function AdminLoginForm() {
  const router = useRouter()
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError("")

    try {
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
      router.replace("/admin")
      router.refresh()
    } catch {
      setError("로그인 처리 중 오류가 발생했습니다.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)}>
      <label className={styles.formLabel} htmlFor="admin-password">
        관리자 비밀번호
      </label>
      <input
        id="admin-password"
        className={styles.formInput}
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        aria-label="관리자 비밀번호"
      />
      {error ? <p className={styles.formError}>{error}</p> : null}
      <button
        type="submit"
        className={`${styles.btn} ${styles.btnPrimary}`}
        disabled={submitting}
      >
        {submitting ? "확인 중..." : "로그인"}
      </button>
    </form>
  )
}
