import { requireAdmin } from "@/server/auth/require-admin";
import { clubDailyCheckins, clubMemberMonthCheckins, clubMonthCheckins, clubCumulativeCheckins } from "@/server/performance";
import { kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";

export default async function ClubPerformanceDetail({ params, searchParams }: { params: Promise<{ clubId: string }>; searchParams: Promise<{ month?: string }> }) {
  await requireAdmin();
  const { clubId } = await params;
  const month = (await searchParams).month || kstMonthKey();
  const club = await prisma.club.findUnique({ where: { id: clubId } });
  if (!club) notFound();
  const [monthCount, cumulative, daily, members] = await Promise.all([
    clubMonthCheckins(clubId, month),
    clubCumulativeCheckins(clubId),
    clubDailyCheckins(clubId, month),
    clubMemberMonthCheckins(clubId, month),
  ]);
  const users = await prisma.user.findMany({ where: { id: { in: members.map((row) => row.userId) } }, select: { id: true, nickname: true } });
  const names = new Map(users.map((user) => [user.id, user.nickname]));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{club.name} 실적</h1>
      <p className="text-base">이번 달 체크인 횟수 {monthCount}회 · 누적 체크인 횟수 {cumulative}회</p>
      <section className="rounded-3xl bg-white p-4">
        <h2 className="font-bold">날짜별 체크인 기록</h2>
        <ul className="mt-2 space-y-1 text-base">{daily.map((row) => <li key={row.date}>{row.date} · {row.count}회</li>)}</ul>
      </section>
      <section className="rounded-3xl bg-white p-4">
        <h2 className="font-bold">회원별 상세</h2>
        <ul className="mt-2 space-y-1 text-base">{members.map((row) => <li key={row.userId}>{names.get(row.userId) ?? "회원"} · {row.count}회</li>)}</ul>
      </section>
    </div>
  );
}
