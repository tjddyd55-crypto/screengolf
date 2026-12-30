"use client"

import { useEffect, useRef, useState } from "react"

type CountUpNumberProps = {
  value: number
  durationMs?: number
}

export default function CountUpNumber({
  value,
  durationMs = 700,
}: CountUpNumberProps) {
  const [shown, setShown] = useState(value)
  const fromRef = useRef(value)
  const frameRef = useRef<number | null>(null)

  useEffect(() => {
    const from = fromRef.current
    const start = performance.now()
    const delta = value - from

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      setShown(Math.round(from + delta * t))
      if (t < 1) {
        frameRef.current = window.requestAnimationFrame(tick)
      } else {
        fromRef.current = value
      }
    }

    frameRef.current = window.requestAnimationFrame(tick)
    return () => {
      if (frameRef.current != null) {
        window.cancelAnimationFrame(frameRef.current)
      }
    }
  }, [value, durationMs])

  return <>{shown}</>
}
