import { authorizeDisplay, currentMonthParam, displayCorsHeaders, displayError, displayQrPayload } from "@/server/display-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = authorizeDisplay(request);
  if (!auth.ok) return displayError(auth.status, auth.message);
  const storeId = new URL(request.url).searchParams.get("storeId") || "default";
  void currentMonthParam;
  return Response.json(await displayQrPayload(storeId), { headers: displayCorsHeaders() });
}
