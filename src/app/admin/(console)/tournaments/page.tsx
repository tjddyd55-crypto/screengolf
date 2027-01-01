import Link from "next/link";
import { createTournamentAction } from "@/app/actions/admin";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { TOURNAMENT_STATUS_LABEL } from "@/lib/labels";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function AdminTournamentsPage() {
  await requireAdmin();
  const [tournaments, clubs] = await Promise.all([
    prisma.tournament.findMany({ orderBy: { eventDate: "desc" }, include: { club: true } }),
    prisma.club.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">동호회 대회</h1>
      <ActionForm action={createTournamentAction}>
        <Field label="대회명"><input name="name" required className={controlClass} /></Field>
        <Field label="대상 동호회">
          <select name="clubId" className={controlClass}><option value="">매장 전체</option>{clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select>
        </Field>
        <Field label="경기 날짜"><input type="date" name="eventDate" required className={controlClass} /></Field>
        <p className="text-sm text-muted">예: 2026-11-10</p>
        <Field label="경기 방식"><input name="format" defaultValue="스트로크" className={controlClass} /></Field>
        <Field label="동점 처리">
          <select name="tieBreak" className={controlClass}><option value="SHARED_RANK_SKIP">같은 순위 후 건너뜀</option><option value="SHARED_RANK_DENSE">같은 순위 후 이어서</option></select>
        </Field>
        <Field label="참가자 (쉼표로 구분)"><input name="participants" className={controlClass} placeholder="김민수, 이서연" /></Field>
        <Field label="시상"><input name="awardInfo" className={controlClass} /></Field>
        <SubmitButton>대회 등록</SubmitButton>
      </ActionForm>
      <ul className="space-y-2">
        {tournaments.map((tournament) => (
          <li key={tournament.id}>
            <Link href={`/admin/tournaments/${tournament.id}`} className="flex min-h-12 items-center rounded-2xl bg-white px-4 text-base">
              {tournament.name} · {tournament.club?.name ?? "매장"} · {TOURNAMENT_STATUS_LABEL[tournament.status]}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
