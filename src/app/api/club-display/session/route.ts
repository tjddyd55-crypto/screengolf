import { authenticateDisplayRequest } from "@/lib/display/device-auth"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const device = authenticateDisplayRequest(request)
  return Response.json(
    {
      success: true,
      enrolled: Boolean(device),
      pairingRequired: !device,
    },
    { headers: { "Cache-Control": "no-store" } },
  )
}
