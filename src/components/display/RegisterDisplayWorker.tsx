"use client"

import { useEffect } from "react"

export function RegisterDisplayWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return
    navigator.serviceWorker.register("/store-display-sw.js", { scope: "/store/" }).catch(() => {
      console.warn("전광판 오프라인 등록 실패")
    })
  }, [])
  return null
}
