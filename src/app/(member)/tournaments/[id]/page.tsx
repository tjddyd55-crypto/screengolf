import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatKstDate } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { memberContext } from "@/server/member-context";
import { canReadTournament, standings } from "@/server/tournaments";

export default async function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await memberContext();
  if (!context) redirect("/login");
  const { id } = await params;
  const tournament = await prisma.tournament.findUnique({ where: { id }, include: { club: true, participants: true } });
  if (!tournament) notFound();
  const allowed = await canReadTournament({ clubId: tournament.clubId, userId: context.user.id, isAdmin: false });
  if (!allowed) {
    return <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-6">이 대회 순위는 해당 동호회 회원과 매장 관리자만 볼 수 있습니다.</p>;
  }
  const rows = await standings(id);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{tournament.name}</h1>
      <p className="text-sm leading-6 text-muted">
        {tournament.club?.name ?? "매장 대회"} · {formatKstDate(tournament.eventDate)} · {tournament.format}
      </p>
      <p className="text-sm">{tournament.awardInfo || "시상 정보가 없습니다."}</p>
      <p className="text-sm text-muted">동점은 {tournament.tieBreak === "SHARED_RANK_SKIP" ? "같은 순위 후 다음 순위를 건너뜁니다." : "같은 순위 후 다음 순위를 이어서 줍니다."}</p>
      <ol className="space-y-2" data-testid="standings">
        {rows.map((row) => (
          <li key={row.participantId} className="flex items-center justify-between rounded-2xl bg-white px-4 py-3">
            <span>{row.rank}위 {row.displayName}</span>
            <span className="font-semibold">{row.score}</span>
          </li>
        ))}
      </ol>
      {rows.length === 0 ? <p className="text-sm text-muted">아직 결과가 없습니다.</p> : null}
      <div className="grid grid-cols-2 gap-2 text-sm font-semibold">
        <Link href={`/tournaments/${id}/print`} className="flex min-h-12 items-center justify-center rounded-2xl border border-line bg-white">인쇄 화면</Link>
        <a href={`/api/tournaments/${id}/pdf`} className="flex min-h-12 items-center justify-center rounded-2xl bg-pine text-base text-white">순위 파일</a>
      </div>
    </div>
  );
}
