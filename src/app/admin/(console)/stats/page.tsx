import { StatsCharts } from "@/components/stats-charts";
import { resolveStatsRange, type StatsPreset } from "@/lib/kst";
import { won } from "@/lib/utils";
import { SOURCE_LABEL } from "@/lib/labels";
import { loadStats } from "@/server/stats";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ preset?: string; from?: string; to?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const preset = (["today", "7d", "month", "lastMonth", "custom"].includes(query.preset ?? "") ? query.preset : "month") as StatsPreset;
  const range = resolveStatsRange({ preset, from: query.from, to: query.to });
  const stats = await loadStats(range.start, range.end);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">통계·보고서</h1>
      <p className="text-base text-muted">{range.label}. 체크인 횟수를 매출로 보지 않습니다. 같은 회원 같은 날짜는 한 번만 집계됩니다.</p>
      <form className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-4">
        <select name="preset" defaultValue={preset} className="min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base">
          <option value="today">오늘</option>
          <option value="7d">최근 7일</option>
          <option value="month">이번 달</option>
          <option value="lastMonth">지난달</option>
          <option value="custom">직접 날짜</option>
        </select>
        <label className="block text-sm">
          시작
          <input type="date" name="from" defaultValue={query.from} className="mt-1 min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base" />
          <span className="mt-1 block text-muted">예: 2026-11-10</span>
        </label>
        <label className="block text-sm">
          끝
          <input type="date" name="to" defaultValue={query.to} className="mt-1 min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base" />
          <span className="mt-1 block text-muted">예: 2026-11-10</span>
        </label>
        <button className="min-h-12 w-full rounded-2xl bg-pine text-base font-semibold text-white">조회</button>
      </form>
      <div className="grid grid-cols-2 gap-3">
        <Metric label="체크인" value={`${stats.totalCheckIns}`} />
        <Metric label="평일 18~23시" value={`${stats.weekdayEvening}`} />
        <Metric label="주말" value={`${stats.weekend}`} />
        <Metric label="혜택 원가" value={won(stats.benefitCost)} />
        <Metric label="재방문 비율" value={stats.revisitRate == null ? "-" : `${Math.round(stats.revisitRate * 100)}%`} />
        <Metric label="혜택 사용" value={`${stats.benefitCount}`} />
      </div>
      <StatsCharts daily={stats.byDay} hourly={stats.byHour} />
      <section className="rounded-3xl bg-white p-4 text-base">
        <h2 className="font-bold">동호회별 체크인</h2>
        {stats.byClub.map((club) => <p key={club.clubId} className="mt-2">{club.name} {club.count}회</p>)}
        <h2 className="mt-4 font-bold">신규 가입 유입</h2>
        {stats.sources.map((source) => <p key={source.source} className="mt-2">{SOURCE_LABEL[source.source as keyof typeof SOURCE_LABEL] ?? source.source} {source.count}</p>)}
        {stats.sources.length === 0 ? <p className="mt-2 text-muted">유입 기록이 없습니다.</p> : null}
      </section>
      <a href={`/api/admin/stats.csv?preset=${preset}&from=${query.from ?? ""}&to=${query.to ?? ""}`} className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-pine text-base font-semibold text-white">표 내려받기</a>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <section className="rounded-3xl bg-white p-4"><p className="text-sm text-muted">{label}</p><p className="mt-2 text-xl font-bold">{value}</p></section>;
}
