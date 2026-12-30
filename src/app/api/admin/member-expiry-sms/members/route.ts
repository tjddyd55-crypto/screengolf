import { NextResponse } from "next/server"
import { listMembers } from "@/lib/db/store-members"

export const dynamic = "force-dynamic"

export async function GET() {
  const members = listMembers({ filter: "all" }).map((member) => ({
    id: member.id,
    name: member.name,
    nickname: member.nickname,
    plan_name: member.plan_name,
    expires_at: member.expires_at,
    is_active: member.is_active,
  }))
  return NextResponse.json({ success: true, data: members })
}
