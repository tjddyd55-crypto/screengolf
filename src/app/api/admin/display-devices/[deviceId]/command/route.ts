import { NextResponse } from "next/server"
import { enqueueDeviceCommand } from "@/lib/db/display-devices"

export const dynamic = "force-dynamic"

type RouteContext = {
  params: Promise<{ deviceId: string }>
}

export async function POST(request: Request, context: RouteContext) {
  const { deviceId } = await context.params
  const body = (await request.json()) as { type?: string }
  if (body.type !== "refresh" && body.type !== "rotate_qr") {
    return NextResponse.json(
      { success: false, error: "지원하지 않는 명령입니다." },
      { status: 400 },
    )
  }

  const command = enqueueDeviceCommand(decodeURIComponent(deviceId), body.type)
  return NextResponse.json({ success: true, data: command })
}
