import Link from "next/link";
import { redirect } from "next/navigation";
import { StoreMark } from "@/components/store-mark";
import { kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { memberMonthCheckins } from "@/server/performance";
import { clubRewardSummary } from "@/server/rewards";
import { memberContext } from "@/server/member-context";
import { todayClaim } from "@/server/benefits";
import { userHasQualifyingClub } from "@/server/clubs";

export default async function CheckInDonePage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const context = await memberContext();
  if (!context) redirect("/login");
  const { id } = await searchParams;
  const row = id ? await prisma.checkIn.findFirst({ where: { id, userId: context.user.id } }) : null;
  if (!row) redirect("/dashboard");
  const month = kstMonthKey();
  const myCount = await memberMonthCheckins(context.user.id, month);
  const summary = row.clubId ? await clubRewardSummary(row.clubId, month) : null;
  const clubCount = summary?.checkins ?? 0;
  const claim = await todayClaim(context.user.id);
  const eligible = await userHasQualifyingClub(context.user.id);
  const club = row.clubId ? await prisma.club.findUnique({ where: { id: row.clubId } }) : null;
  const achieved = Boolean(summary && summary.progress.achievedRewards.length > 0);
  return (
    <main className="ui-page">
      <StoreMark />
      <h1 className="text-2xl font-bold">체크인 완료</h1>
      {achieved ? (
        <section className="rounded-3xl bg-pine p-5 text-white" data-testid="checkin-celebrate">
          <p className="text-xl font-bold">축하합니다!</p>
          <p className="mt-2 text-base leading-7">{club?.name} 목표를 달성했습니다. {summary?.progress.achievedRewards.join(", ")}</p>
        </section>
      ) : null}
      <section className="ui-card space-y-2 text-base leading-7">
        <p>적립된 동호회 {club?.name ?? "일반 회원 체크인"}</p>
        <p>이번 달 개인 체크인 횟수 {myCount}회</p>
        {row.clubId ? <p>이번 달 동호회 체크인 횟수 {clubCount}회</p> : <p>일반 회원 체크인은 동호회 실적에 포함되지 않습니다.</p>}
        {summary?.progress.nextTarget ? <p>다음 상품까지 {summary.progress.remaining}회 남았습니다.</p> : null}
      </section>
      {eligible && !claim ? (
        <Link href="/benefits" className="flex min-h-12 items-center justify-center rounded-2xl bg-pine text-base font-semibold text-white">
          무료 혜택 사용하기
        </Link>
      ) : null}
      <Link href="/dashboard" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold">
        회원 홈
      </Link>
    </main>
  );
}
