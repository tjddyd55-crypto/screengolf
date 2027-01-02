import { NextResponse } from "next/server";
import { getAdminSession } from "@/server/auth/session";
import { getAuthSmsAdminStatus } from "@/server/sms/status";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAdminSession();
  if (!session?.admin) {
    return NextResponse.json({ success: false, error: "관리자 로그인이 필요합니다." }, { status: 401 });
  }
  const data = await getAuthSmsAdminStatus();
  return NextResponse.json({ success: true, data });
}
