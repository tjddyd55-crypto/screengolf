import { canManageStore } from "@/lib/admin/store-access";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ADMIN_COOKIE, MEMBER_COOKIE } from "@/server/auth/cookie-names";
import { adminFromToken, memberFromToken } from "@/server/auth/request-session";

const MEMBER_PATH = /^\/(dashboard|clubs|benefits|mypage|history|leader|tournaments)(\/|$)/;

function isAdminPublic(pathname: string): boolean {
  return pathname === "/admin/login" || pathname === "/admin/setup";
}

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

function redirectTo(request: NextRequest, pathname: string): NextResponse {
  return NextResponse.redirect(new URL(pathname, request.url), 307);
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);
  const returnPath = `${pathname}${request.nextUrl.search}`.replace(/[\r\n]/g, "").slice(0, 300);
  requestHeaders.set("x-pathname", returnPath);

  try {
    if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
      const admin = await adminFromToken(request.cookies.get(ADMIN_COOKIE)?.value);
      if (!admin) return NextResponse.json({success:false,error:"로그인이 필요합니다."}, {status:401});
      const clubApi = /^\/api\/admin\/(clubs|performance\.csv|stats\.csv)\/?$/.test(pathname);
      const authSmsApi = pathname.startsWith("/api/admin/auth-sms");
      if (!clubApi && !authSmsApi && !canManageStore(admin.id)) return NextResponse.json({success:false,error:"매장 권한이 필요합니다."}, {status:403});
    }
    if (isAdminPath(pathname) && !isAdminPublic(pathname)) {
      const admin = await adminFromToken(request.cookies.get(ADMIN_COOKIE)?.value);
      if (!admin) return redirectTo(request, "/admin/login");
    }
    if (MEMBER_PATH.test(pathname) && pathname !== "/clubs/apply") {
      const member = await memberFromToken(request.cookies.get(MEMBER_COOKIE)?.value);
      if (!member) {
        const next = encodeURIComponent(returnPath);
        return redirectTo(request, `/login?next=${next}&reason=expired`);
      }
    }
  } catch {
    return new NextResponse("인증을 확인할 수 없습니다.", { status: 503 });
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/api/admin/:path*", "/((?!_next/static|_next/image|favicon.ico|images/|api/).*)"],
};
