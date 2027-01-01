import Link from "next/link";
import { notFound } from "next/navigation";
import { addParticipantAction, adminScoreAction } from "@/app/actions/admin";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { prisma } from "@/lib/prisma";
import { standings } from "@/server/tournaments";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function AdminTournamentDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const tournament = await prisma.tournament.findUnique({ where: { id }, include: { participants: true } });
  if (!tournament) notFound();
  const rows = await standings(id);
  const rankOf = new Map(rows.map((row) => [row.participantId, row.rank]));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{tournament.name}</h1>
      <p className="text-sm">{tournament.awardInfo}</p>
      <ol className="space-y-2" data-testid="admin-standings">
        {rows.map((row) => (
          <li key={row.participantId} className="rounded-2xl bg-white px-4 py-3">{row.rank}위 {row.displayName} {row.score}</li>
        ))}
      </ol>
      {tournament.participants.map((participant) => (
        <ActionForm key={participant.id} action={adminScoreAction}>
          <input type="hidden" name="tournamentId" value={tournament.id} />
          <input type="hidden" name="participantId" value={participant.id} />
          <Field label={`${participant.displayName} 현재 ${rankOf.get(participant.id) ?? "-"}위`}>
            <input name="score" type="number" min={1} max={200} required className={controlClass} />
          </Field>
          <SubmitButton>점수 저장</SubmitButton>
        </ActionForm>
      ))}
      <ActionForm action={addParticipantAction}>
        <input type="hidden" name="tournamentId" value={tournament.id} />
        <Field label="참가자 추가"><input name="displayName" className={controlClass} /></Field>
        <SubmitButton variant="secondary">추가</SubmitButton>
      </ActionForm>
      <Link href={`/tournaments/${tournament.id}`} className="flex min-h-11 items-center text-base font-semibold text-pine">회원용 순위표</Link>
    </div>
  );
}
