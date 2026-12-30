import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin/require-admin"
import {
  approveDeviceByPairingCode,
  deleteAllPendingEnrollments,
  listEnrolledDevices,
  listEnrollmentAudit,
} from "@/lib/db/display-enrollment"

export const dynamic = "force-dynamic"

function clientKey(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  )
}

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

export async function POST(request: Request) {
  const denied = await requireAdminApi()
  if (denied) return denied

  try {
    const body = (await request.json()) as {
      action?: string
      pairingCode?: string
      unitCode?: string
      label?: string
    }
    if (body.action === "purge_pending") {
      const deleted = deleteAllPendingEnrollments()
      return NextResponse.json({ success: true, data: { deleted } })
    }
    const unitCode = body.unitCode?.trim()
    if (!body.pairingCode || !unitCode) {
      return NextResponse.json(
        { success: false, error: "등록 코드와 전광판을 입력하세요." },
        { status: 400 },
      )
    }

    const device = approveDeviceByPairingCode({
      pairingCode: body.pairingCode,
      unitCode,
      label: body.label,
      rateKey: `admin-approve:${clientKey(request)}`,
    })
    return NextResponse.json({ success: true, data: device })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "기기 승인에 실패했습니다."
    const status = message === "RATE_LIMITED" ? 429 : 400
    return NextResponse.json(
      {
        success: false,
        error:
          message === "RATE_LIMITED"
            ? "승인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요."
            : message,
      },
      { status },
    )
  }
}
