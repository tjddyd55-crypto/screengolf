import { clearAdminSession } from "@/server/auth/session"
export async function POST() {
  await clearAdminSession()
  return Response.json({ success: true })
}
