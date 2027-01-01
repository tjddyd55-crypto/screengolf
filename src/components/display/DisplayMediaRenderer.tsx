"use client"

import { useEffect, useRef, useState } from "react"

type DisplayMediaRendererProps = {
  fileUrl: string
  fileType: "image" | "pdf" | "video"
  mimeType: string
  variant: "full" | "split"
  title?: string
  adminMode?: boolean
  loop?: boolean
  durationSec?: number | null
  onEnded?: () => void
  onLoadStateChange?: (state: "loading" | "loaded" | "error") => void
}

function releaseVideo(video: HTMLVideoElement | null) {
  if (!video) return
  video.pause()
  video.removeAttribute("src")
  video.load()
}

export default function DisplayMediaRenderer({
  fileUrl,
  fileType,
  mimeType,
  variant,
  title,
  adminMode = false,
  loop = true,
  durationSec = null,
  onEnded,
  onLoadStateChange,
}: DisplayMediaRendererProps) {
  const [loadError, setLoadError] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    return () => releaseVideo(videoRef.current)
  }, [fileUrl])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Preserve legacy display and store synchronization timing.
    setLoadError(false)
    onLoadStateChange?.("loading")
  }, [fileUrl, fileType, mimeType, onLoadStateChange])

  useEffect(() => {
    if (!durationSec || durationSec <= 0) return
    const id = window.setTimeout(() => onEnded?.(), durationSec * 1000)
    return () => window.clearTimeout(id)
  }, [durationSec, fileUrl, onEnded])

  function markError() {
    setLoadError(true)
    onLoadStateChange?.("error")
  }

  function markLoaded() {
    setLoadError(false)
    onLoadStateChange?.("loaded")
  }

  if (loadError) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          color: "#94a3b8",
          fontSize: variant === "full" ? (adminMode ? 16 : 28) : adminMode ? 14 : 22,
          textAlign: "center",
          padding: adminMode ? 12 : 24,
          gap: 8,
        }}
      >
        <span>
          {adminMode
            ? "파일을 불러오지 못했습니다. 파일 URL 또는 저장 상태를 확인하세요."
            : "파일을 표시할 수 없습니다"}
        </span>
        {adminMode && fileUrl ? (
          <a href={fileUrl} target="_blank" rel="noreferrer" style={{ color: "#38bdf8", fontSize: 12 }}>
            파일 URL 확인
          </a>
        ) : null}
      </div>
    )
  }

  if (fileType === "video" || mimeType === "video/mp4") {
    return (
      <video
        key={fileUrl}
        data-testid="display-video"
        ref={(node) => {
          videoRef.current = node
          if (node) node.muted = true
        }}
        src={fileUrl}
        muted
        autoPlay
        loop={loop}
        playsInline
        controls={adminMode}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block",
          background: "#000",
        }}
        onLoadedData={markLoaded}
        onError={markError}
        onEnded={() => {
          if (!loop) onEnded?.()
        }}
      />
    )
  }

  if (fileType === "pdf" || mimeType === "application/pdf") {
    return (
      <div style={{ width: "100%", height: "100%", position: "relative" }}>
        <object
          data={`${fileUrl}#toolbar=0&navpanes=0&scrollbar=0`}
          type="application/pdf"
          style={{
            width: "100%",
            height: "100%",
            display: "block",
            border: "none",
            background: "#000",
          }}
          onLoad={markLoaded}
          onError={markError}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              color: "#94a3b8",
              gap: 8,
              padding: 16,
              textAlign: "center",
            }}
          >
            <div>PDF</div>
            <div style={{ fontSize: 14 }}>{title || "PDF 파일"}</div>
            {adminMode ? (
              <a href={fileUrl} target="_blank" rel="noreferrer" style={{ color: "#38bdf8", fontSize: 13 }}>
                새 창에서 보기
              </a>
            ) : (
              <span>PDF를 표시할 수 없습니다</span>
            )}
          </div>
        </object>
      </div>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={fileUrl}
      alt={title || "전광판 미디어"}
      loading="eager"
      style={{
        width: "100%",
        height: "100%",
        objectFit: "contain",
        display: "block",
      }}
      onLoad={markLoaded}
      onError={markError}
    />
  )
}
