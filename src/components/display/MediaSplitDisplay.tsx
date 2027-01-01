"use client"

import { useState } from "react"
import DisplayMediaRenderer from "./DisplayMediaRenderer"
import type { DisplayMediaPayload } from "@/lib/display/types"

type MediaSplitDisplayProps = {
  left: DisplayMediaPayload
  right: DisplayMediaPayload
  onFatalError?: () => void
}

export default function MediaSplitDisplay({ left, right, onFatalError }: MediaSplitDisplayProps) {
  const [failed, setFailed] = useState(false)
  if (failed || left.fileMissing || right.fileMissing) {
    return (
      <div data-testid="media-fallback" style={{ width: "100vw", height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#0b1220", color: "#e2e8f0", fontSize: 28 }}>
        일산 가자 24시 스크린 골프 · 미디어를 표시할 수 없어 순위 화면으로 전환합니다.
      </div>
    )
  }
  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        background: "#0f172a",
        display: "grid",
        gridTemplateColumns: "1fr 1px 1fr",
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#000000",
          overflow: "hidden",
        }}
      >
        <DisplayMediaRenderer
          fileUrl={left.fileUrl}
          fileType={left.fileType}
          mimeType={left.mimeType}
          variant="split"
          onLoadStateChange={(state) => {
            if (state === "error") {
              setFailed(true)
              onFatalError?.()
            }
          }}
        />
      </div>

      <div style={{ background: "rgba(255,255,255,0.18)" }} />

      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#000000",
          overflow: "hidden",
        }}
      >
        <DisplayMediaRenderer
          fileUrl={right.fileUrl}
          fileType={right.fileType}
          mimeType={right.mimeType}
          variant="split"
          onLoadStateChange={(state) => {
            if (state === "error") {
              setFailed(true)
              onFatalError?.()
            }
          }}
        />
      </div>
    </div>
  )
}
