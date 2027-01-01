import { NextResponse } from "next/server"
import { containsClubApiSecret, containsPersonalData } from "./sanitize"
import { getClubApiRuntimeConfig } from "./env"
import type { ClubFetchResult } from "./types"

export function clubDisplayJson<T>(result: ClubFetchResult<T>) {
  const config = getClubApiRuntimeConfig()
  const body = {
    success: Boolean(result.data),
    data: result.data,
    stale: result.stale,
    lastSuccessAt: result.lastSuccessAt,
    error: result.error,
    source: result.source,
  }

  if (containsClubApiSecret(body, config.apiKey)) {
    return NextResponse.json(
      { success: false, error: "응답을 안전하게 만들 수 없습니다." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    )
  }

  if (result.data && containsPersonalData(result.data)) {
    return NextResponse.json(
      { success: false, error: "개인정보가 포함된 응답을 차단했습니다." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    )
  }

  return NextResponse.json(body, {
    status: result.data ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  })
}
