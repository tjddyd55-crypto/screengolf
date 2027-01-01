import { requireAdmin } from "@/server/auth/require-admin";
import { prisma } from "@/lib/prisma";
import { formatKstDateTime, kstMonthKey } from "@/lib/kst";
import { listAdminRewards, REWARD_STATUS_LABEL } from "@/server/rewards";
import { rewardPayoutActionLabel } from "@/lib/labels";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { cancelRewardAction, confirmMonthCloseAction, payRewardAction, saveRewardEventAction } from "@/app/actions/rewards";

export default async function RewardsAdminPage({ searchParams }: { searchParams: Promise<{ month?: string; eventId?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const month = query.month || kstMonthKey();
  const [events, achievements, clubs, admins] = await Promise.all([
    prisma.rewardEvent.findMany({ include: { tiers: { orderBy: { targetCount: "asc" } }, clubs: true }, orderBy: { createdAt: "desc" } }),
    listAdminRewards(month),
    prisma.club.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.adminUser.findMany({ select: { id: true, name: true } }),
  ]);
  const adminName = new Map(admins.map((admin) => [admin.id, admin.name]));
  const editing = events.find((event) => event.id === query.eventId);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">상품 관리</h1>
      <ActionForm action={saveRewardEventAction} className="ui-card space-y-3">
        <h2 id="reward-policy" className="text-xl font-bold">상품 정책</h2>
        {editing ? <input type="hidden" name="eventId" value={editing.id} /> : null}
        <Field label="이벤트명"><input name="title" required defaultValue={editing?.title} className={controlClass} /></Field>
        <Field label="적용 시작일"><input name="startsOn" type="date" required defaultValue={editing?.startsOn} className={controlClass} /></Field>
        <Field label="적용 종료일"><input name="endsOn" type="date" required defaultValue={editing?.endsOn} className={controlClass} /></Field>
        <Field label="적용 월 (선택, YYYY-MM)"><input name="applyMonth" defaultValue={editing?.applyMonth ?? ""} className={controlClass} /></Field>
        <Field label="대상"><select name="scope" defaultValue={editing?.scope ?? "ALL"} className={controlClass}><option value="ALL">전체 동호회</option><option value="SELECTED">특정 동호회</option></select></Field>
        <Field label="특정 동호회">{clubs.map((club) => <label key={club.id} className="flex min-h-11 items-center gap-2 text-base"><input type="checkbox" name="clubIds" value={club.id} defaultChecked={editing?.clubs.some((row) => row.clubId === club.id)} />{club.name}</label>)}</Field>
        <Field label="최소 인증 활성 회원 수"><input name="minActiveMembers" type="number" defaultValue={editing?.minActiveMembers ?? 5} className={controlClass} /></Field>
        <Field label="목표 체크인 횟수 (쉼표)"><input name="targets" placeholder="30,50,100" defaultValue={editing?.tiers.map((tier) => tier.targetCount).join(",")} className={controlClass} /></Field>
        <Field label="상품명 (쉼표)"><input name="rewardNames" placeholder="관리자가 정한 상품" defaultValue={editing?.tiers.map((tier) => tier.rewardName).join(",")} className={controlClass} /></Field>
        <Field label="상품 설명 (쉼표)"><input name="descriptions" defaultValue={editing?.tiers.map((tier) => tier.description).join(",")} className={controlClass} /></Field>
        <Field label="수량 (쉼표)"><input name="quantities" placeholder="1,1,1" defaultValue={editing?.tiers.map((tier) => tier.quantity).join(",")} className={controlClass} /></Field>
        <Field label="유효기간(일)"><input name="validityDays" type="number" defaultValue={editing?.tiers[0]?.validityDays ?? ""} className={controlClass} /></Field>
        <Field label="상품 이미지"><input name="image" type="file" accept="image/jpeg,image/png,image/webp" className={controlClass} /></Field>
        <Field label="지급 방식"><select name="payoutMode" defaultValue={editing?.payoutMode ?? "HIGHEST_ONLY"} className={controlClass}><option value="HIGHEST_ONLY">최고 달성 단계만 지급</option><option value="CUMULATIVE">각 단계별 누적 지급</option></select></Field>
        <Field label="확정 방식"><select name="confirmMode" defaultValue={editing?.confirmMode ?? "INSTANT"} className={controlClass}><option value="INSTANT">즉시 달성</option><option value="MONTH_CLOSE">월 마감 후 확정</option></select></Field>
        <label className="flex min-h-12 items-center gap-2 text-base"><input type="checkbox" name="allowDuplicate" defaultChecked={editing?.allowDuplicate} /> 중복 지급 허용</label>
        <label className="flex min-h-12 items-center gap-2 text-base"><input type="checkbox" name="displayPublic" defaultChecked={editing?.displayPublic ?? true} /> 전광판 공개</label>
        <label className="flex min-h-12 items-center gap-2 text-base"><input type="checkbox" name="isActive" defaultChecked={editing?.isActive ?? false} /> 활성화</label>
        <SubmitButton>{editing ? "상품 정책 수정" : "상품 정책 저장"}</SubmitButton>
      </ActionForm>
      <section className="space-y-2">
        <h2 className="text-xl font-bold">등록된 정책</h2>
        {events.map((event) => (
          <article key={event.id} className="rounded-3xl bg-white p-4 text-base">
            <p className="font-bold">{event.title}</p>
            <p>{event.startsOn} ~ {event.endsOn} · {event.isActive ? "활성" : "비활성"} · {event.displayPublic ? "전광판 공개" : "전광판 비공개"}</p>
            <p>{event.tiers.map((tier) => `${tier.targetCount}회 ${tier.rewardName} ${tier.quantity}개`).join(" / ")}</p>
            {event.tiers[0]?.imageId ? (
              // eslint-disable-next-line @next/next/no-img-element -- Admin preview uses the authenticated media route.
              <img src={`/api/media/${event.tiers[0].imageId}`} alt="" className="mt-2 max-h-32 rounded-2xl" />
            ) : null}
            <a href={`/admin/rewards?eventId=${event.id}`} className="mt-2 inline-flex min-h-11 items-center font-semibold text-pine">정책 수정</a>
          </article>
        ))}
      </section>
      <ActionForm action={confirmMonthCloseAction}>
        <input type="hidden" name="month" value={month} />
        <SubmitButton>이번 달 마감 확정</SubmitButton>
      </ActionForm>
      <section id="reward-payouts" className="space-y-3">
        <h2 className="text-xl font-bold">{month} 달성·지급</h2>
        {achievements.map((row) => (
          <article key={row.id} className="rounded-3xl bg-white p-4 text-base leading-7">
            <p className="font-bold">{row.club.name} · {row.event.title}</p>
            <p>적용 연월 {row.periodKey} · 달성 체크인 횟수 {row.achievedCheckins}회 · {formatKstDateTime(row.achievedAt)}</p>
            <p>{row.tier.rewardName} {row.tier.quantity}개 · 상태 {REWARD_STATUS_LABEL[row.status]}</p>
            {row.status === "PENDING_PAYOUT" || row.status === "ACHIEVED" ? (
              <ActionForm action={payRewardAction} className="mt-2 space-y-2">
                <input type="hidden" name="achievementId" value={row.id} />
                <Field label="지급 대상자"><input name="recipientName" required className={controlClass} /></Field>
                <Field label="지급 메모"><input name="memo" className={controlClass} /></Field>
                <SubmitButton>지급 처리</SubmitButton>
              </ActionForm>
            ) : null}
            {row.payouts.map((payout) => (
              <div key={payout.id} className="mt-2 rounded-2xl bg-sand p-3">
                <p>지급 대상 {payout.recipientName} · 처리 {adminName.get(payout.processedByAdminId) ?? "관리자"} · {formatKstDateTime(payout.processedAt)}</p>
                {payout.memo ? <p>메모 {payout.memo}</p> : null}
                {payout.cancelledAt ? <p>취소 {formatKstDateTime(payout.cancelledAt)} · 사유 {payout.cancelReason}</p> : (
                  <ActionForm action={cancelRewardAction} className="mt-2 space-y-2">
                    <input type="hidden" name="payoutId" value={payout.id} />
                    <Field label="취소 사유"><input name="reason" required className={controlClass} /></Field>
                    <SubmitButton variant="danger">지급 취소</SubmitButton>
                  </ActionForm>
                )}
                <ul className="mt-2 text-sm text-muted">
                  {payout.history.map((item) => <li key={item.id}>{rewardPayoutActionLabel(item.action)} · {formatKstDateTime(item.createdAt)}</li>)}
                </ul>
              </div>
            ))}
          </article>
        ))}
      </section>
    </div>
  );
}
