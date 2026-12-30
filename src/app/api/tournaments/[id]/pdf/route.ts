import { htmlMessage } from "@/lib/html-message";
import { getAdminSession, getMemberSession } from "@/server/auth/session";
import { standingsPdf } from "@/server/exports";
import { prisma } from "@/lib/prisma";
import { canReadTournament, standings } from "@/server/tournaments";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const [member, admin] = await Promise.all([getMemberSession(), getAdminSession()]);
  if (!member && !admin) return htmlMessage("로그인이 필요합니다.", 401);
  const { id } = await context.params;
  const tournament = await prisma.tournament.findUnique({ where: { id } });
  if (!tournament) return htmlMessage("대회를 찾을 수 없습니다.", 404);
  const allowed = await canReadTournament({
    clubId: tournament.clubId,
    userId: member?.user?.id ?? null,
    isAdmin: Boolean(admin?.admin),
  });
  if (!allowed) {
    return htmlMessage("이 대회 순위표는 해당 동호회 회원과 매장 관리자만 받을 수 있습니다.", 403);
  }
  const pdf = await standingsPdf(tournament.name, await standings(id));
  return new Response(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="tournament-${id}.pdf"` },
  });
}
