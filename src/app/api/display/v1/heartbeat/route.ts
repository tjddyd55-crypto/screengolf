import { authorizeDisplay, displayCorsHeaders, displayError, recordHeartbeat } from "@/server/display-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = authorizeDisplay(request);
  if (!auth.ok) return displayError(auth.status, auth.message);
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return displayError(400, "입력 형식을 확인해 주세요.");
  }
  if (typeof body.deviceId !== "string") return displayError(400, "장비 식별자가 필요합니다.");
  const acked = Array.isArray(body.ackedCommandIds) ? body.ackedCommandIds.filter((id): id is string => typeof id === "string") : [];
  try {
    const payload = await recordHeartbeat({
      deviceId: body.deviceId,
      screen: typeof body.screen === "string" ? body.screen : "",
      mode: typeof body.mode === "string" ? body.mode : "",
      lastDataAt: typeof body.lastDataAt === "string" ? body.lastDataAt : undefined,
      clientVersion: typeof body.clientVersion === "string" ? body.clientVersion : "",
      label: typeof body.label === "string" ? body.label : "",
      unit: typeof body.unit === "string" ? body.unit : "",
      ackedCommandIds: acked,
    });
    return Response.json(payload, { headers: displayCorsHeaders() });
  } catch {
    return displayError(400, "장비 상태를 저장하지 못했습니다.");
  }
}
