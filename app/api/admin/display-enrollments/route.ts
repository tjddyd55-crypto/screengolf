import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin/require-admin"
import {
  listEnrolledDevices,
  listEnrollmentAudit,
} from "@/lib/db/display-enrollment"

export const dynamic = "force-dynamic"

export async function GET() {
  const denied = await requireAdminApi()
  if (denied) return denied

  return NextResponse.json({
    success: true,
    data: {
      devices: listEnrolledDevices(),
      audit: listEnrollmentAudit(30),
    },
  })
}
