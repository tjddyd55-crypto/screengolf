import Link from "next/link";
import { redirect } from "next/navigation";
import { MemberShell } from "@/components/member-shell";
import { ClubHero } from "@/components/club-hero";
import { MemberProgress } from "@/components/member-progress";
import { kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { memberMonthCheckins, rankingForMonth } from "@/server/performance";
import { clubRewardSummary } from "@/server/rewards";
import { memberContext } from "@/server/member-context";

export default async function CheckInDonePage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const context = await memberContext();
  if (!context) redirect("/login");
  const { id } = await searchParams;
  const row = id ? await prisma.checkIn.findFirst({ where: { id, userId: context.user.id } }) : null;
  if (!row || row.cancelledAt) redirect("/dashboard");
  const month = kstMonthKey();
  const rank = (await rankingForMonth(month)).find(c=>c.id===row.clubId)?.rank;
  const myCount = await memberMonthCheckins(context.user.id, month);
  const summary = row.clubId ? await clubRewardSummary(row.clubId, month) : null;
  const clubCount = summary?.checkins ?? 0;
  const active = context.memberships.some(m=>m.status==="ACTIVE" && m.club.status==="ACTIVE");
  const club = row.clubId ? await prisma.club.findUnique({ where: { id: row.clubId } }) : null;
  const achieved = Boolean(summary && summary.progress.achievedRewards.length > 0);
  return (
    <MemberShell active={active}><main className="space-y-4">
      <div className="text-center py-3"><span className="mx-auto grid place-items-center size-14 rounded-full bg-emerald-100 text-pine text-3xl">✓</span>
      <h1 className="text-2xl font-bold">체크인 완료</h1></div>
      <ClubHero title={(club?.name ?? "내 기록")+(rank?" · "+rank+"위":"")} label={Number(month.slice(-2))+"월 체크인 횟수"} mine={myCount} count={clubCount}/>
      <MemberProgress userId={context.user.id} myCheckins={myCount}/>
      {achieved ? (
        <section className="rounded-3xl bg-pine p-5 text-white" data-testid="checkin-celebrate">
          <p className="text-xl font-bold">축하합니다!</p>
          <p className="mt-2 text-base leading-7">{club?.name} 목표를 달성했습니다. {summary?.progress.achievedRewards.join(", ")}</p>
        </section>
      ) : null}

      {active ? (
        <Link href="/benefits" className="flex min-h-12 items-center justify-center rounded-2xl bg-pine text-base font-semibold text-white">
          내 혜택 보기
        </Link>
      ) : null}
      <Link href="/dashboard" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold">
        회원 홈
      </Link>
    </main></MemberShell>
  );
}
