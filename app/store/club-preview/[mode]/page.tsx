"use client"

import { use } from "react"
import ClubQrDisplay from "@/components/display/club/ClubQrDisplay"
import ClubRankingDisplay from "@/components/display/club/ClubRankingDisplay"
import ClubRewardsDisplay from "@/components/display/club/ClubRewardsDisplay"
import { useClubDisplayRuntime } from "@/components/display/club/useClubDisplayRuntime"
import { useEffect, useState } from "react"

type PageProps = {
  params: Promise<{ mode: string }>
}

/** 운영 송출을 바꾸지 않는 동호회 화면 미리보기 */
export default function ClubPreviewPage({ params }: PageProps) {
  const { mode } = use(params)
  const [now, setNow] = useState<Date | null>(null)
  const runtime = useClubDisplayRuntime({
    unitCode: "preview",
    mode,
    enabled: true,
  })

  useEffect(() => {
    setNow(new Date())
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  if (mode === "club_qr") {
    return (
      <ClubQrDisplay
        qr={runtime.qr}
        stale={runtime.stale}
        now={now}
        refreshFailed={runtime.qrRefreshFailed}
      />
    )
  }
  if (mode === "club_rewards") {
    return <ClubRewardsDisplay rewards={runtime.rewards} stale={runtime.stale} />
  }
  return (
    <ClubRankingDisplay
      ranking={runtime.ranking}
      stale={runtime.stale}
      now={now}
    />
  )
}
