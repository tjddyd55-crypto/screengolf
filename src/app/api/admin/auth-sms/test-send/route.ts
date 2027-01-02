import { NextResponse } from "next/server";
import { getAdminSession } from "@/server/auth/session";
import { sendAdminAuthSmsTest } from "@/server/sms/admin-test-send";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session?.admin) {
    return NextResponse.json({ success: false, error: "관리자 로그인이 필요합니다." }, { status: 401 });
  }
  let body: { phone?: string; confirmed?: boolean };
  try {
    body = (await request.json()) as { phone?: string; confirmed?: boolean };
  } catch {
    return NextResponse.json({ success: false, error: "입력 형식을 확인해 주세요." }, { status: 400 });
  }
  const result = await sendAdminAuthSmsTest({
    phone: String(body.phone ?? ""),
    confirmed: body.confirmed === true,
  });
  if (!result.ok) {
    return NextResponse.json({ success: false, ...result }, { status: 400 });
  }
  return NextResponse.json({ success: true, data: result });
}
