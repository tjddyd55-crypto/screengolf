import Link from "next/link";
import { leaderScoreAction } from "@/app/actions/leader";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { NoticeCard } from "@/components/notice-card";
import { prisma } from "@/lib/prisma";
import { requireLeader } from "@/server/leader-guard";

export default async function LeaderTournamentsPage() {
  const context = await requireLeader();
  const tournaments = await prisma.tournament.findMany({
    where: { clubId: context.current!.clubId },
    include: { participants: true },
    orderBy: { eventDate: "desc" },
  });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">대회 점수</h1>
      {tournaments.length === 0 ? <NoticeCard title="등록된 대회가 없습니다" body="관리자가 대회를 만든 뒤 점수를 입력합니다." /> : null}
      {tournaments.map((tournament) => (
        <section key={tournament.id} className="rounded-3xl bg-white p-4">
          <Link href={`/tournaments/${tournament.id}`} className="flex min-h-12 items-center text-base font-bold text-pine">
            {tournament.name}
          </Link>
          {tournament.participants.map((participant) => (
            <ActionForm key={participant.id} action={leaderScoreAction} className="mt-3 space-y-2">
              <input type="hidden" name="tournamentId" value={tournament.id} />
              <input type="hidden" name="participantId" value={participant.id} />
              <Field label={`${participant.displayName} 점수`}>
                <input name="score" type="number" min={1} max={200} required className={controlClass} />
              </Field>
              <SubmitButton>점수 저장</SubmitButton>
            </ActionForm>
          ))}
        </section>
      ))}
    </div>
  );
}
