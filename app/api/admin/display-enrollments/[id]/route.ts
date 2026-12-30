import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin/require-admin"
import {
  deletePendingEnrollment,
  reenrollDevice,
  renameEnrolledDevice,
  revokeEnrolledDevice,
} from "@/lib/db/display-enrollment"

export const dynamic = "force-dynamic"

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(request: Request, context: RouteContext) {
  const denied = await requireAdminApi()
  if (denied) return denied

  try {
    const { id } = await context.params
    const body = (await request.json()) as {
      action?: string
      label?: string
    }

    if (body.action === "approve") {
      return NextResponse.json(
        {
          success: false,
          error: "대기 기기는 입구 PC에 표시된 등록 코드를 입력해야만 승인할 수 있습니다.",
        },
        { status: 400 },
      )
    }
    if (body.action === "rename") {
      return NextResponse.json({
        success: true,
        data: renameEnrolledDevice(id, body.label ?? ""),
      })
    }
    if (body.action === "delete") {
      deletePendingEnrollment(id)
      return NextResponse.json({ success: true, data: { id } })
    }
    if (body.action === "revoke") {
      return NextResponse.json({
        success: true,
        data: revokeEnrolledDevice(id),
      })
    }
    if (body.action === "reenroll") {
      return NextResponse.json({
        success: true,
        data: reenrollDevice(id),
      })
    }

    return NextResponse.json(
      { success: false, error: "지원하지 않는 작업입니다." },
      { status: 400 },
    )
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "기기 처리에 실패했습니다."
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
