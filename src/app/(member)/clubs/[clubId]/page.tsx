import { rankingForMonth, operationalCheckInWhere } from "@/server/performance";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { NoticeCard } from "@/components/notice-card";
import { StatusBadge } from "@/components/status-badge";
import { formatKstDate, formatKstDateTime, kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { BenefitHighlight } from "@/components/benefit-highlight";
import { benefitGate, canViewClubDetails, listPublicMembers } from "@/server/clubs";
import { canOperateClub } from "@/server/club-access";
import { memberContext } from "@/server/member-context";

export default async function ClubPage({ params }: { params: Promise<{ clubId: string }> }) {
  const context = await memberContext();
  if (!context) redirect("/login");
  const { clubId } = await params;
  const club = await prisma.club.findUnique({ where: { id: clubId } });
  if (!club) notFound();
  const allowed = await canViewClubDetails(context.user.id, clubId);
  if (!allowed) {
    return <NoticeCard title="다른 동호회의 신청은 볼 수 없습니다" href="/clubs/current" action="내 동호회로" />;
  }
  const month = kstMonthKey();
  const [members, gate, monthCheckins, myCheckins, notices, events, tournaments] = await Promise.all([
    listPublicMembers(clubId),
    benefitGate(clubId),
    prisma.checkIn.count({ where: operationalCheckInWhere({ clubId, kstDate: { startsWith: month } }) }),
    context ? prisma.checkIn.count({ where: operationalCheckInWhere({ clubId, userId: context.user.id, kstDate: { startsWith: month } }) }) : Promise.resolve(0),
    prisma.announcement.findMany({ where: { clubId, status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, take: 3 }),
    prisma.clubEvent.findMany({ where: { clubId, startsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" }, take: 3 }),
    prisma.tournament.findMany({ where: { clubId }, orderBy: { eventDate: "desc" }, take: 3 }),
  ]);
  const mine = context?.memberships.find((item) => item.clubId === clubId);
  const ranking = mine?.status === "ACTIVE" && club.status==="ACTIVE" ? (await rankingForMonth(month)).filter(c=>c.status==="ACTIVE" && (c.displayPublic || c.id===clubId)).slice(0,5) : [];
  const canManage = canOperateClub(mine);
  const progress = Math.max(0, Math.min(100, Math.round((gate.activeCount / Math.max(gate.min, 1)) * 100)));
  return (
    <div className="space-y-4">
      {ranking.length>0 && <section className="ui-card">
        <h2 className="text-lg font-bold">{Number(month.slice(-2))}월 동호회 순위</h2>
        <p className="text-muted text-sm">공개 동호회 및 내 동호회 · 체크인 횟수</p>
        {ranking.map(c=><div key={c.id} className="flex gap-3 border-b border-line py-3">
          <b>{c.rank}위</b><span className="flex-1">{c.name}</span><b className="text-pine">{c.checkins}회</b>
        </div>)}
      </section>}
      <header className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-2xl font-bold">{club.name}</h1>
        <StatusBadge kind="club" value={club.status} />
      </header>
      <section className="rounded-3xl bg-white p-5">
        <p className="text-base text-muted">등록 회원</p>
        <p className="mt-1 text-2xl font-bold">
          {members.length}명 <span className="text-base font-medium text-muted">/ 인증 {gate.activeCount}명 · 필요 {gate.min}명</span>
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-sand" aria-hidden>
          <div className="h-full rounded-full bg-pine" style={{ width: `${progress}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 text-base">
          <p>
            <span className="block text-muted">이번 달 동호회 체크인</span>
            <span className="font-semibold">{monthCheckins}회</span>
          </p>
          <p>
            <span className="block text-muted">나의 이번 달 체크인</span>
            <span className="font-semibold">{myCheckins}회</span>
          </p>
          <p>
            <span className="block text-muted">다음 모임</span>
            <span className="font-semibold">{events[0] ? formatKstDateTime(events[0].startsAt) : club.regularMeeting || "미정"}</span>
          </p>
          <p>
            <span className="block text-muted">무료 혜택</span>
            <span className="font-semibold">{gate.eligible ? "사용 가능" : "아직 열리지 않음"}</span>
          </p>
        </div>
        {!gate.eligible ? <p className="mt-4 text-base leading-7">{gate.reason}</p> : null}
      </section>
      <BenefitHighlight />
      {canManage ? (
        <Link href="/leader" className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-pine text-base font-semibold text-white">
          동호회 운영
        </Link>
      ) : null}
      <section className="rounded-3xl bg-white p-5">
        <h2 className="text-lg font-bold">회원</h2>
        {members.length === 0 ? <p className="mt-3 text-base text-muted">활성 회원이 없습니다.</p> : null}
        <ul className="mt-2 divide-y divide-line" data-testid="member-list">
          {members.map((member) => (
            <li key={member.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 py-3">
              <span className="min-w-0 truncate text-base font-semibold">{member.nickname}</span>
              <span className="flex items-center gap-2">
                <StatusBadge kind="role" value={member.role} />
                {member.userStatus !== "ACTIVE" ? <StatusBadge kind="user" value={member.userStatus} /> : null}
              </span>
              <span className="col-span-2 text-base text-muted">{member.lastVisitAt ? formatKstDate(member.lastVisitAt) : "체크인 없음"}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">공지</h2>
        {notices.length === 0 ? <NoticeCard title="등록된 공지가 없습니다" /> : null}
        {notices.map((notice) => (
          <article key={notice.id} className="rounded-3xl bg-white p-5">
            <h3 className="text-base font-semibold">{notice.title}</h3>
            <p className="mt-2 line-clamp-3 text-base leading-7 text-muted">{notice.body}</p>
          </article>
        ))}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">일정</h2>
        {events.length === 0 ? <NoticeCard title="예정된 일정이 없습니다" /> : null}
        {events.map((event) => (
          <article key={event.id} className="rounded-3xl bg-white p-5">
            <h3 className="text-base font-semibold">{event.title}</h3>
            <p className="mt-1 text-base text-muted">{formatKstDateTime(event.startsAt)}</p>
          </article>
        ))}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">대회</h2>
        {tournaments.length === 0 ? <NoticeCard title="등록된 대회가 없습니다" /> : null}
        {tournaments.map((tournament) => (
          <Link key={tournament.id} href={`/tournaments/${tournament.id}`} className="flex min-h-12 items-center rounded-3xl bg-white px-5 text-base font-semibold">
            <span className="min-w-0 truncate">{tournament.name}</span>
          </Link>
        ))}
      </section>
    </div>
  );
}
