import { NextResponse, type NextRequest } from "next/server"
import { isProtectedAdminPath, isAdminApiPath } from "@/lib/admin/access"
import { ADMIN_COOKIE_NAME, ADMIN_LOGIN_PATH } from "@/lib/admin/constants-auth"
import {
  isAdminAuthConfigured,
  verifySessionToken,
} from "@/lib/admin/session-token"

function unauthorizedApiResponse(): NextResponse {
  return NextResponse.json(
    { success: false, error: "관리자 인증이 필요합니다." },
    { status: 401 },
  )
}

function redirectToLogin(request: NextRequest): NextResponse {
  const loginUrl = request.nextUrl.clone()
  loginUrl.pathname = ADMIN_LOGIN_PATH
  loginUrl.search = ""
  return NextResponse.redirect(loginUrl)
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (!isProtectedAdminPath(pathname)) {
    return NextResponse.next()
  }

  const configured = isAdminAuthConfigured()
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value
  const authenticated =
    configured && token ? await verifySessionToken(token) : false

  if (authenticated) {
    return NextResponse.next()
  }

  if (isAdminApiPath(pathname)) {
    return unauthorizedApiResponse()
  }

  return redirectToLogin(request)
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/api/admin", "/api/admin/:path*"],
}
