import { NextResponse } from "next/server";
import { getAdminSession } from "@/server/auth/session";
import { adminLabelForAuthSms } from "@/server/sms/errors";
import { queryAligoRemain } from "@/server/sms/remain";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await getAdminSession();
  if (!session?.admin) {
    return NextResponse.json({ success: false, error: "관리자 로그인이 필요합니다." }, { status: 401 });
  }
  const result = await queryAligoRemain();
  if (!result.ok) {
    return NextResponse.json({
      success: false,
      errorCode: result.errorCode,
      error: adminLabelForAuthSms(result.errorCode),
    });
  }
  return NextResponse.json({ success: true, data: result });
}
