import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { memberContext } from "@/server/member-context";
import { canReadTournament, standings } from "@/server/tournaments";

export default async function PrintStandingsPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await memberContext();
  if (!context) redirect("/login");
  const { id } = await params;
  const tournament = await prisma.tournament.findUnique({ where: { id } });
  if (!tournament) notFound();
  const allowed = await canReadTournament({ clubId: tournament.clubId, userId: context.user.id, isAdmin: false });
  if (!allowed) {
    return <p className="p-4 text-base">이 대회 순위표는 해당 동호회 회원과 매장 관리자만 인쇄할 수 있습니다.</p>;
  }
  const rows = await standings(id);
  return (
    <article className="bg-white p-4 print:p-0">
      <h1 className="text-2xl font-bold">{tournament.name}</h1>
      <p className="mt-1 text-base">일산 가자 24시 스크린 골프</p>
      <ol className="mt-4 space-y-2">
        {rows.map((row) => (
          <li key={row.participantId} className="flex justify-between border-b border-line py-2">
            <span>{row.rank}위 {row.displayName}</span>
            <span>{row.score}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-base text-muted">브라우저 인쇄로 종이나 파일로 저장할 수 있습니다.</p>
    </article>
  );
}
