import DisplayOverview from "../(manage)/DisplayOverview";
import {canManageStore} from "@/lib/admin/store-access";
import Link from "next/link";
import { kstDateString, resolveStatsRange } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { loadStats } from "@/server/stats";
import { dashboardMetrics } from "@/server/performance";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function AdminHomePage() {
  const {admin} = await requireAdmin();
  const month = resolveStatsRange({ preset: "month" });
  const metrics = await dashboardMetrics();
  const [stats, todayCount] = await Promise.all([
    loadStats(month.start, month.end),
    prisma.checkIn.count({ where: { kstDate: kstDateString(), cancelledAt: null } }),
  ]);
  const pendingPersonal = await prisma.memberGrant.count({where:{cancelled:false,paidAt:null}});
  const cards = [
    ["개인 상품 지급 대기", String(pendingPersonal)],
    ["앱 회원 수", `${metrics.members}`],
    ["전체 동호회 수", `${metrics.clubs}`],
    ["운영 중 동호회 수", `${metrics.activeClubs}`],
    ["승인 대기 동호회 수", `${metrics.pendingClubs}`],
    ["오늘 체크인 횟수", `${metrics.todayCount}`],
    ["이번 달 체크인 횟수", `${metrics.monthCount}`],
    ["지난달 체크인 횟수", `${metrics.lastMonthCount}`],
    ["목표 달성 동호회 수", `${metrics.achievedClubs}`],
    ["동호회 상품 지급 대기", `${metrics.pendingPayouts}`],
    ["이번 달 무료 혜택", `${stats.benefitCount}`],
  ];
  void todayCount;
  return (
    <div>
      <h1 className="text-2xl font-bold">대시보드</h1>
      <p className="mt-1 text-base text-muted">체크인 횟수는 매출이 아닙니다.</p>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map(([label, value]) => (
          <section key={label} className="rounded-3xl bg-white p-4">
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-2 text-xl font-bold">{value}</p>
          </section>
        ))}
      </div>
      <Link href="/admin/performance" className="mt-4 inline-flex min-h-12 items-center rounded-2xl bg-pine px-4 text-base font-semibold text-white">
        동호회 실적 보기
      </Link>
      {canManageStore(admin.id) && <div className="mt-6"><DisplayOverview /></div>}
    </div>
  );
}
