import { authorizeDisplay, currentMonthParam, displayCorsHeaders, displayError, displayRewardsPayload } from "@/server/display-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = authorizeDisplay(request);
  if (!auth.ok) return displayError(auth.status, auth.message);
  const month = currentMonthParam(new URL(request.url).searchParams.get("month"));
  return Response.json(await displayRewardsPayload(month), { headers: displayCorsHeaders() });
}
