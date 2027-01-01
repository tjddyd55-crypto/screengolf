import "server-only";
import { prisma } from "@/lib/prisma";
import { getMemberSession, readCurrentClubId } from "@/server/auth/session";

export async function memberContext() {
  const session = await getMemberSession();
  if (!session?.user) return null;
  const memberships = await prisma.clubMember.findMany({
    where: { userId: session.user.id },
    include: { club: true },
    orderBy: { joinedAt: "asc" },
  });
  const active = memberships.filter((membership) => membership.status === "ACTIVE");
  const preferred = await readCurrentClubId();
  const current = active.find((membership) => membership.clubId === preferred) ?? active[0] ?? null;
  return { user: session.user, memberships, current };
}
