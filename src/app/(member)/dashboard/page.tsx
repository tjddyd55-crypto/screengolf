import {linkedPass} from "@/server/store-link";
import {operationalCheckInWhere} from "@/server/performance";
import {milestone} from "@/lib/admin/milestones";
import Scan from "@/components/scan";
import { redirect } from "next/navigation";
import { switchClub } from "@/app/actions/member";
import { ClubPathCards } from "@/components/club-path-cards";
import { NoticeCard } from "@/components/notice-card";
import { StatusBadge } from "@/components/status-badge";
import { memberContext } from "@/server/member-context";
import { benefitGate } from "@/server/clubs";
import { kstDateString, kstMonthKey, formatKstDateTime } from "@/lib/kst";
import { APPLICATION_STATUS_LABEL } from "@/lib/labels";
import { prisma } from "@/lib/prisma";
import { memberMonthCheckins, rankingForMonth } from "@/server/performance";
import { clubRewardSummary } from "@/server/rewards";
import { todayClaim } from "@/server/benefits";
import { getSettings } from "@/server/settings";
import { appUrl } from "@/lib/env";
import { invitationState, openInvitationToken } from "@/server/clubs";
import { CopyLink } from "@/components/copy-link";
import Link from "next/link";

export default async function DashboardPage() {
  const context = await memberContext();
  if (!context) redirect("/login");
  const userId=context.user.id;
  const [pass,total,rules,grants]=await Promise.all([
    linkedPass(context.user),
    prisma.checkIn.count({where:operationalCheckInWhere({userId})}),
    prisma.memberRewardRule.findMany({where:{active:true},orderBy:{target:"asc"}}),
    prisma.memberGrant.findMany({where:{userId,cancelled:false},include:{rule:true},orderBy:[{paidAt:{sort:"desc",nulls:"first"}},{createdAt:"desc"}]})
  ]);
  const month = kstMonthKey();
  const settings = await getSettings();
  const clubId = context.current?.clubId;
  const today = kstDateString();
  const rejectedRequests = await prisma.clubJoinRequest.findMany({
    where: { userId: context.user.id, status: "REJECTED" },
    include: { club: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
    take: 3,
  });
  const activeClubs = context.memberships.filter((item) => item.status === "ACTIVE");
  const [myCheckins, todayCheckin, claim, notice, nextEvent, ranking] = await Promise.all([
    memberMonthCheckins(context.user.id, month),
    prisma.checkIn.findUnique({ where: { userId_storeId_kstDate: { userId: context.user.id, storeId: settings.storeId, kstDate: today } } }),
    todayClaim(context.user.id),
    prisma.announcement.findFirst({
      where: { status: "PUBLISHED", OR: [{ scope: "GLOBAL" }, { clubId: clubId ?? "__none__" }] },
      orderBy: { publishedAt: "desc" },
    }),
    clubId ? prisma.clubEvent.findFirst({ where: { clubId, startsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" } }) : Promise.resolve(null),
    rankingForMonth(month),
  ]);
  const canCheckIn = activeClubs.some(item => item.club.status === "ACTIVE");
  const clubCards = await Promise.all(activeClubs.map(async (item) => {
    const summary = await clubRewardSummary(item.clubId, month);
    const rank = ranking.find((row) => row.id === item.clubId)?.rank ?? null;
    const gate = await benefitGate(item.clubId);
    return { item, count: summary.checkins, summary, rank, gate };
  }));
  const applications = context.memberships.filter(
    (item) => item.role === "LEADER" && item.source === "APPLICATION" && item.status === "ACTIVE",
  );
  const applicationStatus = ["PENDING", "HOLD", "REJECTED"].includes(context.current?.club.status ?? "")
    ? context.current?.club.status
    : null;
  const invite = clubId
    ? await prisma.clubInvitation.findFirst({ where: { clubId, revokedAt: null }, orderBy: { createdAt: "desc" } })
    : null;
  return (
    <div className="space-y-4">
      <div data-testid="dashboard-status">
        {applicationStatus ? <StatusBadge kind="club" value={applicationStatus} /> : <StatusBadge kind="user" value={context.user.status} />}
      </div>
      <Scan/>
      {pass && <section className="ui-card">{pass.name} · 만기 {pass.expires??"미등록"}</section>}
      {(canCheckIn || grants.length > 0) && <section className="ui-card space-y-3">
        <h2 className="text-xl font-bold">개인 누적 체크인 {total}회</h2>
        {rules.map(rule=>{
          const count=rule.monthly?myCheckins:total;
          const {left}=milestone(count,rule.target,rule.recurring);
          return <div key={rule.id}><p>{rule.name} {rule.quantity}{rule.unit} · {rule.monthly?"월간":"누적"} {rule.target}회 {rule.recurring?"마다":""}</p>
            <progress aria-label={rule.name} className="w-full" value={rule.target-left} max={rule.target}/>
            <p>{left?left+"회 남음":"목표 도달"}</p></div>
        })}
        <details><summary className="min-h-12">내 상품 · 지급 대기 {grants.filter(g=>!g.paidAt).length}건</summary>
          {grants.map(g=><p key={g.id}>{g.rule.name} {g.rule.quantity}{g.rule.unit} · {g.milestone}회 · {g.paidAt?"지급 완료":"지급 대기"}</p>)}
        </details>
      </section>}
      {!context.current ? (
        <>
          <NoticeCard title="소속 동호회가 없습니다" body="동호회 가입 후 QR 체크인과 리워드를 이용할 수 있어요." />
          <ClubPathCards />
        </>
      ) : null}
      <section className="space-y-3">
        <Link href="/clubs/apply" className="ui-card block min-h-16" data-testid="dashboard-apply">
          <span className="block text-lg font-bold">동호회 신청</span>
          <span className="mt-2 block text-base leading-7 text-muted">새로운 동호회 등록 신청</span>
        </Link>
        {applications.map((item) => (
          <p key={item.clubId} className="ui-card text-base leading-7" data-testid="application-status">
            {item.club.name} · {APPLICATION_STATUS_LABEL[item.club.status]}
          </p>
        ))}
      </section>
      {rejectedRequests.map((request) => (
        <NoticeCard
          key={request.id}
          title={`${request.club.name} 가입이 거절되었습니다`}
          body="다른 동호회에 신청할 수 있습니다."
          href="/clubs/current"
          action="다른 동호회 보기"
        />
      ))}
      {activeClubs.length > 1 ? (
        <form action={switchClub} className="flex gap-2">
          <select name="clubId" defaultValue={clubId} className="min-h-12 flex-1 rounded-2xl border border-line bg-white px-3 text-base">
            {activeClubs.map((item) => (
              <option key={item.clubId} value={item.clubId}>
                {item.club.name}
              </option>
            ))}
          </select>
          <button className="min-h-12 rounded-2xl bg-pine px-4 text-base font-semibold text-white">전환</button>
        </form>
      ) : null}
      {canCheckIn && <div className="grid grid-cols-2 gap-3">
        <Stat label="오늘 체크인" value={todayCheckin && !todayCheckin.cancelledAt ? "완료" : "아직"} />
        {settings.benefitEnabled && <Stat label="오늘 무료 혜택" value={claim ? "사용함" : "미사용"} />}
        <Stat label="이번 달 내 체크인 횟수" value={`${myCheckins}회`} />
        <Stat label="소속 동호회" value={`${activeClubs.length}곳`} />
      </div>}
      {clubCards.map(({ item, count, summary, rank, gate }) => {
        const target = summary.progress.target || 0;
        const rate = target > 0 ? Math.min(100, Math.round((count / target) * 100)) : 0;
        return (
          <section key={item.clubId} className="rounded-3xl bg-white p-5 text-base leading-7">
            <h2 className="text-lg font-bold">{item.club.name}</h2>
            <p>이번 달 우리 동호회 체크인 횟수 {count}회</p>
            {rank ? <p>현재 동호회 순위 {rank}위</p> : null}
            {target > 0 ? (
              <>
                <p>목표 {target}회 · 달성률 {rate}%</p>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-sand">
                  <div className="h-3 bg-pine" style={{ width: `${rate}%` }} />
                </div>
                <p className="mt-2">{summary.progress.remaining > 0 ? `다음 상품까지 ${summary.progress.remaining}회 남았습니다.` : "이번 목표를 달성했습니다."}</p>
              </>
            ) : null}
            {summary.progress.achievedRewards.length > 0 ? <p>달성 상품 {summary.progress.achievedRewards.join(", ")}</p> : null}
            {summary.achievements.filter((row) => row.status === "PAID").length > 0 ? (
              <p>지급 완료 상품 {summary.achievements.filter((row) => row.status === "PAID").map((row) => row.tier.rewardName).join(", ")}</p>
            ) : null}
            {settings.benefitEnabled && (!gate.eligible ? <p>{gate.reason}</p> : <p>무료 혜택 사용 가능</p>)}
          </section>
        );
      })}
      {invite && context.current?.role === "LEADER" && invitationState(invite) === "active" ? (
        <section className="rounded-3xl bg-white p-5">
          <h2 className="text-lg font-bold">동호회 초대 링크</h2>
          <CopyLink url={`${appUrl()}/invite/${openInvitationToken(invite.tokenSeal) ?? ""}?clubId=${invite.clubId}`} />
        </section>
      ) : context.current?.role === "LEADER" ? (
        <Link href="/leader/invites" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold">
          동호회 초대 링크 만들기
        </Link>
      ) : null}
      {canCheckIn && <Link href="/checkin" className="flex min-h-16 items-center justify-center rounded-3xl bg-pine text-lg font-bold text-white" data-testid="checkin-link">
        매장 방문 체크인
      </Link>}
      <section className="rounded-3xl bg-white p-5">
        <h2 className="text-lg font-bold">다음 정기모임</h2>
        <p className="mt-2 text-base leading-7">
          {nextEvent ? `${nextEvent.title} · ${formatKstDateTime(nextEvent.startsAt)}` : context.current?.club.regularMeeting || "등록된 일정이 없습니다."}
        </p>
      </section>
      <section className="rounded-3xl bg-white p-5">
        <h2 className="text-lg font-bold">공지</h2>
        {notice ? (
          <>
            <p className="mt-2 text-base font-semibold">{notice.title}</p>
            <p className="mt-1 line-clamp-4 text-base leading-7 text-muted">{notice.body}</p>
          </>
        ) : (
          <p className="mt-2 text-base text-muted">아직 공지가 없습니다.</p>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <section className="rounded-3xl bg-white p-4">
      <p className="text-base text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
    </section>
  );
}
