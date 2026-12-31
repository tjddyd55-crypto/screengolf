"use client"
import { useEffect } from "react"

export function RegisterWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => console.warn("앱 등록 실패"))
    }
  }, [])
  return null
}
