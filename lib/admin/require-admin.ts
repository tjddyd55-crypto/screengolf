import { NextResponse } from "next/server"
import { isAdminAuthenticated, isAdminAuthConfigured } from "@/lib/admin/auth"

export async function requireAdminApi(): Promise<NextResponse | null> {
  if (isAdminAuthConfigured() && (await isAdminAuthenticated())) return null
  return NextResponse.json(
    { success: false, error: "관리자 인증이 필요합니다." },
    { status: 401 },
  )
}
