import { getAdminSession } from "@/server/auth/session";
import { clubYearMonthly, rankingForMonth } from "@/server/performance";
import { kstMonthKey } from "@/lib/kst";
import { htmlMessage } from "@/lib/html-message";
import { writeAudit } from "@/server/audit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session?.admin) return htmlMessage("관리자만 다운로드할 수 있습니다.", 401);
  const url = new URL(request.url);
  const month = url.searchParams.get("month") || kstMonthKey();
  const year = Number(url.searchParams.get("year")) || Number(month.slice(0, 4));
  const ranking = await rankingForMonth(month);
  const lines = ["순위,동호회명,해당월체크인횟수,1월,2월,3월,4월,5월,6월,7월,8월,9월,10월,11월,12월,누적"];
  for (const row of ranking) {
    const months = await clubYearMonthly(row.id, year);
    const cumulative = months.reduce((sum, item) => sum + item.count, 0);
    lines.push([row.rank, row.name.replaceAll(",", " "), row.checkins, ...months.map((item) => item.count), cumulative].join(","));
  }
  await writeAudit({ adminId: session.admin.id, action: "PERFORMANCE_CSV", entityType: "Club", metadata: { month, year } });
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"club-performance.csv\"" },
  });
}
