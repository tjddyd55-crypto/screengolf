// All logins use the rate-limited DB-backed administrator sign-in form.
export function POST() {
  return Response.json({ success: false, error: "관리자 로그인 화면에서 다시 로그인해 주세요." }, { status: 401 })
}
