import { authorizeDisplay, currentMonthParam, displayCorsHeaders, displayError, displayRankingPayload } from "@/server/display-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = authorizeDisplay(request);
  if (!auth.ok) return displayError(auth.status, auth.message);
  const month = currentMonthParam(new URL(request.url).searchParams.get("month"));
  return Response.json(await displayRankingPayload(month), { headers: displayCorsHeaders() });
}
