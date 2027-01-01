"use client"

import { useState } from "react"
import DisplayMediaRenderer from "./DisplayMediaRenderer"
import type { DisplayMediaPayload } from "@/lib/display/types"

type MediaFullDisplayProps = {
  media: DisplayMediaPayload
  playback?: {
    durationSec: number | null
    advanceOnEnd: boolean
    loop: boolean
  }
  onFatalError?: () => void
  onAdvance?: () => void
}

export default function MediaFullDisplay({
  media,
  playback,
  onFatalError,
  onAdvance,
}: MediaFullDisplayProps) {
  const [failed, setFailed] = useState(false)

  if (failed || media.fileMissing) {
    return (
      <div
        data-testid="media-fallback"
        style={{
          width: "100vw",
          height: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0b1220",
          color: "#e2e8f0",
          fontSize: 28,
          textAlign: "center",
          padding: 24,
        }}
      >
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
        background: "#000000",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div style={{ width: "100%", height: "100%" }}>
        <DisplayMediaRenderer
          fileUrl={media.fileUrl}
          fileType={media.fileType}
          mimeType={media.mimeType}
          variant="full"
          title={media.title}
          loop={playback?.loop ?? media.fileType !== "video"}
          durationSec={playback?.durationSec ?? null}
          onEnded={() => {
            if (playback?.advanceOnEnd) onAdvance?.()
          }}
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
