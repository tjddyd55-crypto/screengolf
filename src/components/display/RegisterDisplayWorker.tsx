"use client"

import { useEffect } from "react"

async function warmDisplayCache() {
  const urls = new Set<string>([window.location.href])
  for (const entry of performance.getEntriesByType("resource")) {
    const url = entry.name
    if (url.startsWith(window.location.origin)) urls.add(url)
  }
  await Promise.all(
    [...urls].map((url) => fetch(url, { cache: "reload", credentials: "same-origin" }).catch(() => undefined)),
  )
}

export function RegisterDisplayWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return
    void navigator.serviceWorker
      .register("/store-display-sw.js", { scope: "/store/" })
      .then(() => navigator.serviceWorker.ready)
      .then(() => warmDisplayCache())
      .catch(() => {
        console.warn("전광판 오프라인 등록 실패")
      })
  }, [])
  return null
}
