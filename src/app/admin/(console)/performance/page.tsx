import Link from "next/link";
import { kstMonthKey } from "@/lib/kst";
import { clubPeriodCheckins, clubYearMonthly, dashboardMetrics, generalMemberMonthCheckins, operationalCheckInWhere, rankingForMonth } from "@/server/performance";
import { clubRewardSummary } from "@/server/rewards";
import { countActiveMembers } from "@/server/clubs";
import { requireAdmin } from "@/server/auth/require-admin";
import { prisma } from "@/lib/prisma";

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string; q?: string; achieved?: string; payout?: string; sort?: string; from?: string; to?: string }>;
}) {
  await requireAdmin();
  const query = await searchParams;
  const month = query.month && /^\d{4}-\d{2}$/.test(query.month) ? query.month : kstMonthKey();
  const year = Number(query.year) || Number(month.slice(0, 4));
  const metrics = await dashboardMetrics();
  const ranking = await rankingForMonth(month);
  const search = (query.q ?? "").trim();
  const from = query.from && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : "";
  const to = query.to && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : "";
  const rows = [];
  for (const club of ranking.filter((row) => !search || row.name.includes(search))) {
    const summary = await clubRewardSummary(club.id, month);
    const active = await countActiveMembers(club.id);
    const participants = await prisma.checkIn.groupBy({
      by: ["userId"],
      where: operationalCheckInWhere({ clubId: club.id, kstDate: { startsWith: month } }),
    });
    const paid = summary.achievements.some((item) => item.status === "PAID");
    const pending = summary.achievements.some((item) => item.status === "PENDING_PAYOUT");
    const achieved = summary.achievements.some((item) => ["ACHIEVED", "PENDING_PAYOUT", "PAID"].includes(item.status));
    if (query.achieved === "yes" && !achieved) continue;
    if (query.achieved === "no" && achieved) continue;
    if (query.payout === "pending" && !pending) continue;
    if (query.payout === "paid" && !paid) continue;
    if (query.payout === "none" && (paid || pending)) continue;
    const periodCount = from && to ? await clubPeriodCheckins(club.id, from, to) : club.checkins;
    rows.push({ club, summary, active, participants: participants.length, paid, pending, achieved, periodCount });
  }
  if (query.sort === "name") rows.sort((a, b) => a.club.name.localeCompare(b.club.name, "ko"));
  else rows.sort((a, b) => b.periodCount - a.periodCount || a.club.name.localeCompare(b.club.name, "ko"));
  const comparison = await Promise.all(
    ranking.filter((club) => !search || club.name.includes(search)).map(async (club) => ({ club, months: await clubYearMonthly(club.id, year) })),
  );
  const general = await generalMemberMonthCheckins(month);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">동호회 실적</h1>
      <p className="text-base text-muted">모든 수치는 체크인 횟수입니다.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Card label="전체 회원 수" value={`${metrics.members}`} />
        <Card label="전체 동호회 수" value={`${metrics.clubs}`} />
        <Card label="운영 중 동호회 수" value={`${metrics.activeClubs}`} />
        <Card label="승인 대기 동호회 수" value={`${metrics.pendingClubs}`} />
        <Card label="오늘 체크인 횟수" value={`${metrics.todayCount}`} />
        <Card label="이번 달 체크인 횟수" value={`${metrics.monthCount}`} />
        <Card label="지난달 체크인 횟수" value={`${metrics.lastMonthCount}`} />
        <Card label="목표 달성 동호회 수" value={`${metrics.achievedClubs}`} />
        <Card label="상품 지급 대기 건수" value={`${metrics.pendingPayouts}`} />
      </div>
      <p className="text-base">일반 회원 체크인 횟수 {general}회 (동호회 실적과 분리)</p>
      <form className="grid gap-2 md:grid-cols-3">
        <input name="year" defaultValue={String(year)} className="min-h-12 rounded-2xl border border-line px-3 text-base" aria-label="연도" />
        <input name="month" defaultValue={month} className="min-h-12 rounded-2xl border border-line px-3 text-base" aria-label="월" />
        <input name="q" defaultValue={search} placeholder="동호회 검색" className="min-h-12 rounded-2xl border border-line px-3 text-base" />
        <input name="from" type="date" defaultValue={from} className="min-h-12 rounded-2xl border border-line px-3 text-base" aria-label="기간 시작" />
        <input name="to" type="date" defaultValue={to} className="min-h-12 rounded-2xl border border-line px-3 text-base" aria-label="기간 종료" />
        <select name="sort" defaultValue={query.sort ?? "checkins"} className="min-h-12 rounded-2xl border border-line px-3 text-base">
          <option value="checkins">실적순</option>
          <option value="name">이름순</option>
        </select>
        <select name="achieved" defaultValue={query.achieved ?? ""} className="min-h-12 rounded-2xl border border-line px-3 text-base">
          <option value="">달성 여부 전체</option>
          <option value="yes">목표 달성</option>
          <option value="no">미달성</option>
        </select>
        <select name="payout" defaultValue={query.payout ?? ""} className="min-h-12 rounded-2xl border border-line px-3 text-base">
          <option value="">지급 상태 전체</option>
          <option value="pending">지급 대기</option>
          <option value="paid">지급 완료</option>
          <option value="none">지급 없음</option>
        </select>
        <button className="min-h-12 rounded-2xl bg-pine text-base font-semibold text-white">조회</button>
      </form>
      <a href={`/api/admin/performance.csv?month=${month}&year=${year}`} className="inline-flex min-h-12 items-center rounded-2xl border border-line px-4 text-base font-semibold">CSV 다운로드</a>
      <div className="space-y-3 md:hidden">
        {rows.map((row) => (
          <article key={row.club.id} className="rounded-3xl bg-white p-4 text-base">
            <p className="font-bold">{row.club.rank}위 {row.club.name}</p>
            <p>체크인 횟수 {row.periodCount}회</p>
            <p>활성 회원 {row.active}명 · 참여 {row.participants}명</p>
            <Link href={`/admin/performance/${row.club.id}?month=${month}`} className="mt-2 inline-flex min-h-11 items-center font-semibold text-pine">상세 보기</Link>
          </article>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-base">
          <thead>
            <tr className="text-muted">
              <th className="px-2 py-2">순위</th><th>동호회명</th><th>활성 회원</th><th>참여 회원</th><th>체크인 횟수</th><th>목표</th><th>달성률</th><th>다음 상품</th><th>남은 횟수</th><th>지급 상태</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.club.id} className="border-t border-line bg-white">
                <td className="px-2 py-3">{row.club.rank}</td>
                <td>{row.club.name}</td>
                <td>{row.active}</td>
                <td>{row.participants}</td>
                <td>{row.periodCount}</td>
                <td>{row.summary.progress.target || "-"}</td>
                <td>{row.summary.progress.target ? `${Math.min(100, Math.round((row.club.checkins / row.summary.progress.target) * 100))}%` : "-"}</td>
                <td>{row.summary.progress.nextReward ?? "-"}</td>
                <td>{row.summary.progress.remaining}</td>
                <td>{row.paid ? "지급 완료" : row.pending ? "지급 대기" : row.achieved ? "목표 달성" : "진행 중"}</td>
                <td><Link href={`/admin/performance/${row.club.id}?month=${month}`} className="font-semibold text-pine">상세</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="text-xl font-bold">{year}년 월별 비교</h2>
      <div className="space-y-3 md:hidden">
        {comparison.map((row) => (
          <article key={row.club.id} className="rounded-3xl bg-white p-4 text-base">
            <p className="font-bold">{row.club.name}</p>
            <p>누적 {row.months.reduce((sum, item) => sum + item.count, 0)}회</p>
            <p className="text-muted">{row.months.map((item) => `${item.month.slice(5)}월 ${item.count}`).join(" · ")}</p>
          </article>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead><tr><th className="px-2 py-2">동호회</th>{Array.from({ length: 12 }, (_, i) => <th key={i}>{i + 1}월</th>)}<th>누적</th></tr></thead>
          <tbody>
            {comparison.map((row) => (
              <tr key={row.club.id} className="border-t border-line">
                <td className="px-2 py-2">{row.club.name}</td>
                {row.months.map((item) => <td key={item.month}>{item.count}</td>)}
                <td>{row.months.reduce((sum, item) => sum + item.count, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <section className="rounded-3xl bg-white p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 text-xl font-bold">{value}</p>
    </section>
  );
}
