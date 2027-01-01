import { authorizeDisplay, displayCorsHeaders, displayError, displayEventsPayload } from "@/server/display-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = authorizeDisplay(request);
  if (!auth.ok) return displayError(auth.status, auth.message);
  const after = Number.parseInt(new URL(request.url).searchParams.get("after") ?? "0", 10);
  return Response.json(await displayEventsPayload(Number.isFinite(after) && after > 0 ? after : 0), { headers: displayCorsHeaders() });
}
