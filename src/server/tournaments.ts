import "server-only";
import type { TieBreakMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { assertClubRole } from "@/server/clubs";

export type RankedScore = { participantId: string; displayName: string; score: number; rank: number };

export function rankScores(rows: { participantId: string; displayName: string; score: number }[], mode: TieBreakMode): RankedScore[] {
  const sorted = [...rows].sort((left, right) => left.score - right.score || left.displayName.localeCompare(right.displayName, "ko"));
  let rank = 1;
  return sorted.map((row, index) => {
    if (index > 0 && row.score !== sorted[index - 1].score) {
      rank = mode === "SHARED_RANK_SKIP" ? index + 1 : rank + 1;
    }
    return { ...row, rank };
  });
}

export async function canReadTournament(input: { clubId: string | null; userId: string | null; isAdmin: boolean }): Promise<boolean> {
  if (input.isAdmin) return true;
  if (!input.userId) return false;
  if (!input.clubId) return true;
  const membership = await prisma.clubMember.findUnique({
    where: { clubId_userId: { clubId: input.clubId, userId: input.userId } },
  });
  return membership?.status === "ACTIVE";
}

export async function saveTournamentScore(input: {
  tournamentId: string;
  participantId: string;
  score: number;
  adminId?: string;
  userId?: string;
}): Promise<Result<RankedScore[]>> {
  if (!Number.isInteger(input.score) || input.score < 1 || input.score > 200) {
    return fail("SCORE", "점수는 1부터 200 사이의 정수로 입력해 주세요.");
  }
  const tournament = await prisma.tournament.findUnique({ where: { id: input.tournamentId } });
  if (!tournament) return fail("TOURNAMENT", "대회를 찾을 수 없습니다.");
  if (input.userId) {
    if (!tournament.clubId) return fail("FORBIDDEN", "매장 전체 대회 점수는 관리자만 입력할 수 있습니다.");
    const actor = await assertClubRole(input.userId, tournament.clubId, ["LEADER", "STAFF"]);
    if (!actor) return fail("FORBIDDEN", "해당 동호회 운영진만 점수를 입력할 수 있습니다.");
  }
  if (!input.adminId && !input.userId) return fail("FORBIDDEN", "점수를 입력할 권한이 없습니다.");
  const participant = await prisma.tournamentParticipant.findFirst({
    where: { id: input.participantId, tournamentId: tournament.id },
  });
  if (!participant) return fail("PLAYER", "참가자를 찾을 수 없습니다.");

  await prisma.tournamentResult.upsert({
    where: { participantId: participant.id },
    create: {
      tournamentId: tournament.id,
      participantId: participant.id,
      score: input.score,
      enteredByAdminId: input.adminId,
      enteredByUserId: input.userId,
    },
    update: { score: input.score, enteredByAdminId: input.adminId, enteredByUserId: input.userId },
  });
  const ranked = await recomputeRanks(tournament.id, tournament.tieBreak);
  await prisma.tournament.update({ where: { id: tournament.id }, data: { status: "COMPLETED" } });
  return ok(ranked);
}

export async function recomputeRanks(tournamentId: string, mode: TieBreakMode): Promise<RankedScore[]> {
  const results = await prisma.tournamentResult.findMany({
    where: { tournamentId },
    include: { participant: true },
  });
  const ranked = rankScores(
    results.map((row) => ({ participantId: row.participantId, displayName: row.participant.displayName, score: row.score })),
    mode,
  );
  await prisma.$transaction(
    ranked.map((row) =>
      prisma.tournamentResult.update({
        where: { participantId: row.participantId },
        data: { rank: row.rank },
      }),
    ),
  );
  return ranked;
}

export async function standings(tournamentId: string): Promise<RankedScore[]> {
  const rows = await prisma.tournamentResult.findMany({
    where: { tournamentId },
    include: { participant: true },
    orderBy: [{ rank: "asc" }, { score: "asc" }],
  });
  return rows.map((row) => ({
    participantId: row.participantId,
    displayName: row.participant.displayName,
    score: row.score,
    rank: row.rank ?? 0,
  }));
}
