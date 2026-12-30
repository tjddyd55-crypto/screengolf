import { NextResponse } from "next/server"
import {
  isDeviceOnline,
  listDeviceHeartbeats,
} from "@/lib/db/display-devices"
import { getClubApiPublicStatus } from "@/lib/club-display/client"

export const dynamic = "force-dynamic"

export async function GET() {
  const now = Date.now()
  const devices = listDeviceHeartbeats().map((device) => ({
    ...device,
    online: isDeviceOnline(device, now),
    monitorPowerKnown: false,
    monitorPowerLabel: "모니터 전원 상태는 확인할 수 없습니다",
  }))

  return NextResponse.json({
    success: true,
    data: {
      devices,
      clubApi: getClubApiPublicStatus(),
    },
  })
}
