import { NextResponse } from "next/server"
import { unstable_cache } from "next/cache"
import axios from "axios"
import { formatHandicap } from "@/lib/format-handicap"

type RankingItem = {
  rank: number
  name: string
  handicap: string
  userNo?: string
}

export const dynamic = "force-dynamic"

const TARGET_URL = "https://store.sggolf.com/808/main"

type StoreRankingSource = {
  rownum: number
  nickName: string
  sg_handicap: number
  userNo?: string
}

type StoreResponse = {
  shopUserRankingList?: StoreRankingSource[]
}

const readRanking = unstable_cache(async () => {
    const { data: rawData } = await axios.get<string>(TARGET_URL, {
      timeout: 8000,
      headers: {
        "User-Agent": "Mozilla/5.0",
      },
    })

    const normalizedPayload = rawData.replace(/^\{\}\s*&&\s*/, "")
    const parsed = JSON.parse(normalizedPayload) as StoreResponse
    const sourceList = parsed.shopUserRankingList ?? []

    const top100: RankingItem[] = sourceList
      .filter((item) => item.rownum <= 100)
      .sort((a, b) => a.rownum - b.rownum)
      .map((item) => ({
        rank: item.rownum,
        name: item.nickName.trim(),
        handicap: formatHandicap(item.sg_handicap),
        userNo: item.userNo,
      }))

    return top100
}, ["store-ranking-808"], { revalidate: 1800 })

export async function GET() {
  if (process.env.APP_ENV === "test" || process.env.DISABLE_STORE_RANKING_FETCH === "1") {
    return NextResponse.json({ success: false, data: [] })
  }
  try {
    return NextResponse.json({ success: true, data: await readRanking() })
  } catch {
    console.error("[store-ranking] failed to fetch ranking")

    return NextResponse.json({
      success: false,
      data: [],
    })
  }
}
