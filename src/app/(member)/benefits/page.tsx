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
      <h1 className="text-2xl font-bold">오늘의 무료 혜택</h1>
      <BenefitHighlight />
      {claim ? (
        <section className="rounded-3xl bg-white p-6" data-testid="benefit-done">
          <p className="text-base text-muted">오늘 사용</p>
          <p className="mt-2 text-2xl font-bold">{claim.itemName}</p>
          <p className="mt-2 text-xl font-semibold">{formatKstDateTime(claim.claimedAt)}</p>
        </section>
      ) : null}
      {!settings.benefitEnabled ? <NoticeCard title="무료 혜택이 중지되어 있습니다" /> : null}
      {!claim && !checkIn ? <NoticeCard title="오늘 체크인 후 고를 수 있습니다" href="/checkin" action="체크인으로" /> : null}
      {!claim && checkIn && !eligible ? <NoticeCard title="최소 인원을 채운 활성 회원만 사용할 수 있습니다" href="/clubs/current" action="동호회 보기" /> : null}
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
