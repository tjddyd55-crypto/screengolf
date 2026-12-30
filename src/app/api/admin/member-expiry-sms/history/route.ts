import { NextResponse } from "next/server"
import { listMemberExpirySmsLogs } from "@/lib/db/member-expiry-sms"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const status = searchParams.get("status") ?? "all"
  return NextResponse.json({
    success: true,
    data: listMemberExpirySmsLogs({ status }),
  })
}
