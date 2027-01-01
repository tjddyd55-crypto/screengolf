import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import {
  ADMIN_COOKIE_NAME,
  getClearedSessionCookieOptions,
} from "@/lib/admin/auth"

export async function POST() {
  const cookieStore = await cookies()
  cookieStore.set(ADMIN_COOKIE_NAME, "", getClearedSessionCookieOptions())
  return NextResponse.json({ success: true })
}
