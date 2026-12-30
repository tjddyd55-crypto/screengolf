"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function StatsCharts({ daily, hourly }: { daily: { date: string; count: number }[]; hourly: { hour: number; count: number }[] }) {
  if (daily.length === 0) return <p className="rounded-2xl bg-white px-4 py-6 text-base text-muted">이 기간의 체크인이 없습니다.</p>;
  return (
    <div className="space-y-6">
      <section className="h-64 rounded-3xl bg-white p-3">
        <h2 className="px-2 text-base font-bold">날짜별 체크인</h2>
        <ResponsiveContainer width="100%" height="90%">
          <BarChart data={daily}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="date" tick={{ fontSize: 14 }} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tick={{ fontSize: 14 }} width={40} />
            <Tooltip />
            <Bar dataKey="count" fill="#143d32" name="체크인" />
          </BarChart>
        </ResponsiveContainer>
      </section>
      <section className="h-64 rounded-3xl bg-white p-3">
        <h2 className="px-2 text-base font-bold">시간대별 체크인</h2>
        <ResponsiveContainer width="100%" height="90%">
          <BarChart data={hourly}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="hour" tick={{ fontSize: 14 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 14 }} width={40} />
            <Tooltip />
            <Bar dataKey="count" fill="#1f5c49" name="체크인" />
          </BarChart>
        </ResponsiveContainer>
      </section>
    </div>
  );
}
