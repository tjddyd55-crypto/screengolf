import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { BenefitHighlight } from "@/components/benefit-highlight";
import { NoticeCard } from "@/components/notice-card";
import { StoreMark } from "@/components/store-mark";
import { submitCheckIn } from "@/app/actions/member";
import { kstDateString } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { InvalidLink } from "@/components/invalid-link";
import { inspectCheckInQr } from "@/server/checkin";
import { memberContext } from "@/server/member-context";
import { getSettings } from "@/server/settings";

export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const settings = await getSettings();
  const query = await searchParams;
  const token = query.t ?? "";
  const context = await memberContext();
  if (!context) {
    const next = token ? `/checkin?t=${encodeURIComponent(token)}` : "/checkin";
    return (
      <main className="mx-auto max-w-lg px-4 py-10">
        <StoreMark />
        <NoticeCard title="로그인이 필요합니다" body="인증 후 이 화면으로 돌아옵니다. QR이 만료되면 입구 화면을 다시 스캔해 주세요." href={`/login?next=${encodeURIComponent(next)}`} action="로그인하고 체크인" />
      </main>
    );
  }
  const qr = token ? await inspectCheckInQr(token) : null;
  if (token && qr && !qr.ok) {
    const expired = qr.reason === "EXPIRED";
    return (
      <InvalidLink
        title={expired ? "QR이 만료되었습니다" : "유효하지 않거나 만료된 QR입니다"}
        body={expired ? "입구 화면의 새 QR을 다시 스캔해 주세요." : "입구 화면의 QR이 맞는지 다시 확인해 주세요."}
        retryHref="/checkin"
      />
    );
  }
  const today = await prisma.checkIn.findUnique({
    where: { userId_storeId_kstDate: { userId: context.user.id, storeId: settings.storeId, kstDate: kstDateString() } },
  });
  const clubs = context.memberships.filter((item) => item.status === "ACTIVE" && item.club.status === "ACTIVE");
  const hasAffiliation = context.memberships.some((item) => item.status === "ACTIVE");
  const valid = Boolean(qr && qr.ok);
  return (
    <main className="ui-page">
      <StoreMark />
      <p className="text-2xl font-bold">{context.user.name}</p>
      <h1 className="text-base text-muted">방문 체크인</h1>
      <BenefitHighlight />
      {today ? (
        <div className="mt-6">
          <NoticeCard title="오늘 이미 체크인하셨어요" href="/benefits" action="무료 혜택 보기" testId="duplicate-checkin" />
        </div>
      ) : null}
      {!today && (!token || !valid) ? (
        <div className="mt-6">
          <NoticeCard title="매장 QR이 필요합니다" body="입구 화면의 QR을 스캔해 주세요." href="/" action="홈으로" />
        </div>
      ) : null}
      {valid && !today && clubs.length > 0 ? (
        <ActionForm action={submitCheckIn} className="mt-6 space-y-4">
          <input type="hidden" name="token" value={token} />
          {clubs.length > 1 ? (
            <Field label="실적을 적립할 동호회">
              <select name="clubId" className={controlClass} defaultValue={context.current?.clubId ?? clubs[0]?.clubId}>
                {clubs.map((club) => (
                  <option key={club.clubId} value={club.clubId}>
                    {club.club.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <input type="hidden" name="clubId" value={clubs[0]?.clubId} />
          )}
          <SubmitButton>방문 체크인</SubmitButton>
        </ActionForm>
      ) : null}
      {valid && !today && clubs.length === 0 && !hasAffiliation ? (
        <ActionForm action={submitCheckIn} className="mt-6 space-y-4">
          <input type="hidden" name="token" value={token} />
          <p className="text-base leading-7">동호회 없이도 체크인됩니다. 혜택은 없습니다.</p>
          <SubmitButton>방문 체크인</SubmitButton>
        </ActionForm>
      ) : null}
      {valid && !today && clubs.length === 0 && hasAffiliation ? (
        <div className="mt-6">
          <NoticeCard title="운영 중이 아닌 동호회는 체크인할 수 없습니다" href="/" action="홈으로" />
        </div>
      ) : null}
    </main>
  );
}
