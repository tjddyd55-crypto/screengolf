import { htmlMessage } from "@/lib/html-message";
import { resolveStatsRange, type StatsPreset } from "@/lib/kst";
import { getAdminSession } from "@/server/auth/session";
import { loadStats, statsToCsv } from "@/server/stats";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) return htmlMessage("관리자만 다운로드할 수 있습니다.", 401);
  const url = new URL(request.url);
  const preset = (url.searchParams.get("preset") ?? "month") as StatsPreset;
  const range = resolveStatsRange({
    preset: ["today", "7d", "month", "lastMonth", "custom"].includes(preset) ? preset : "month",
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
  });
  const csv = statsToCsv(await loadStats(range.start, range.end));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"gaja-stats.csv\"",
    },
  });
}
