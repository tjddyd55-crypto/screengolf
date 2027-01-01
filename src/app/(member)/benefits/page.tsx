import { MemberProgress } from "@/components/member-progress";
import { memberMonthCheckins } from "@/server/performance";
import { clubRewardSummary } from "@/server/rewards";
import { kstMonthKey } from "@/lib/kst";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BenefitHighlight } from "@/components/benefit-highlight";
import { NoticeCard } from "@/components/notice-card";
import { submitBenefit } from "@/app/actions/member";
import { CATEGORY_LABEL } from "@/lib/labels";
import { formatKstDateTime, kstDateString } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { todayClaim } from "@/server/benefits";
import { userHasQualifyingClub } from "@/server/clubs";
import { memberContext } from "@/server/member-context";
import { getSettings } from "@/server/settings";
import { redirect } from "next/navigation";

export default async function BenefitsPage() {
  const context = await memberContext();
  if (!context) redirect("/login");
  const club = context.memberships.filter(m=>m.status==="ACTIVE" && m.club.status==="ACTIVE").sort((a,b)=>Number(b.clubId===context.current?.clubId)-Number(a.clubId===context.current?.clubId))[0];
  if(!club) redirect("/dashboard");
  const summary=await clubRewardSummary(club.clubId,kstMonthKey());
  const settings = await getSettings();
  const claim = await todayClaim(context.user.id);
  const checkIn = await prisma.checkIn.findUnique({
    where: { userId_storeId_kstDate: { userId: context.user.id, storeId: settings.storeId, kstDate: kstDateString() } },
  });
  const eligible = await userHasQualifyingClub(context.user.id);
  const items = await prisma.inventoryItem.findMany({
    where: { isFreeItem: true, isActive: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">내 혜택</h1>
      <MemberProgress userId={context.user.id} myCheckins={await memberMonthCheckins(context.user.id)}/>
      <section className="ui-card space-y-2">
        <h2 className="text-lg font-bold">동호회 리워드 · {club.club.name}</h2>
        <p>이번 달 체크인 횟수 {summary.checkins}회</p>
        {summary.progress.target>0 && <progress className="w-full" aria-label="동호회 목표" value={summary.checkins} max={summary.progress.target}/>}
        {summary.progress.remaining>0 && <p>다음 상품까지 {summary.progress.remaining}회</p>}
        {summary.progress.achievedRewards.map((name,i)=><p key={i}>달성 상품 · {name}</p>)}
      </section>
      <Link className="block ui-card" href="/history">체크인 및 혜택 내역</Link>
      {settings.benefitEnabled && <h2 className="text-xl font-bold">오늘의 무료 혜택</h2>}
      <BenefitHighlight />
      {claim ? (
        <section className="rounded-3xl bg-white p-6" data-testid="benefit-done">
          <p className="text-base text-muted">오늘 사용</p>
          <p className="mt-2 text-2xl font-bold">{claim.itemName}</p>
          <p className="mt-2 text-xl font-semibold">{formatKstDateTime(claim.claimedAt)}</p>
        </section>
      ) : null}
      {!settings.benefitEnabled ? <NoticeCard title="무료 혜택이 중지되어 있습니다" /> : null}
      {settings.benefitEnabled && !claim && !checkIn ? <NoticeCard title="오늘 체크인 후 고를 수 있습니다" href="/checkin" action="체크인으로" /> : null}
      {settings.benefitEnabled && !claim && checkIn && !eligible ? <NoticeCard title="최소 인원을 채운 활성 회원만 사용할 수 있습니다" href="/clubs/current" action="동호회 보기" /> : null}
      {!claim && settings.benefitEnabled && checkIn && eligible ? (
        <ActionForm action={submitBenefit} className="space-y-3">
          <p className="text-base">오늘은 하나를 고릅니다.</p>
          {items.length === 0 ? <NoticeCard title="등록된 상품이 없습니다" /> : null}
          {items.map((item) => (
            <label key={item.id} className="flex min-h-16 items-center gap-3 rounded-3xl border border-line bg-white px-4 text-base font-semibold">
              <input type="radio" name="itemId" value={item.id} required className="size-5" />
              <span>
                {CATEGORY_LABEL[item.category]} {item.name}
              </span>
            </label>
          ))}
          {items.length > 0 ? <SubmitButton>혜택 사용</SubmitButton> : null}
        </ActionForm>
      ) : null}
    </div>
  );
}
