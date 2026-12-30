type Point = { label: string; count: number };

function CheckInBars({ title, rows }: { title: string; rows: Point[] }) {
  const peak = rows.reduce((max, row) => Math.max(max, row.count), 0);
  const best = rows.find(row => row.count === peak);
  return (
    <section className="rounded-3xl bg-white p-4">
      <h2 className="text-lg font-bold">{title}</h2>
      {best && peak > 0 && (
        <p className="mb-3 text-sm text-muted">최다 체크인 · {best.label} · {peak}회</p>
      )}
      <div className="max-h-80 overflow-y-auto" tabIndex={0} role="region" aria-label={title}>
        <ul>
          {rows.map(({ label, count }) => (
            <li key={label} className="flex min-h-11 items-center gap-3 border-b border-line text-sm tabular-nums">
              <span className="w-24 shrink-0">{label}</span>
              <span aria-hidden="true" className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-sand">
                <span className="block h-full rounded-full bg-emerald-500" style={{ width: (peak ? count / peak * 100 : 0) + "%" }} />
              </span>
              <strong className="min-w-12 text-right">{count.toLocaleString("ko-KR")}회</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function StatsCharts({ daily, hourly }: {
  daily: { date: string; count: number }[];
  hourly: { hour: number; count: number }[];
}) {
  if (!daily.length) return <p className="rounded-2xl bg-white p-4 text-base text-muted">이 기간의 체크인이 없습니다.</p>;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <CheckInBars title="날짜별 체크인 횟수" rows={daily.map(row => ({ label: row.date, count: row.count }))} />
      <CheckInBars title="시간대별 체크인 횟수" rows={hourly.map(row => ({ label: row.hour.toString().padStart(2, "0") + "시", count: row.count }))} />
    </div>
  );
}
