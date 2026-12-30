import { sha256 } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";

async function sessionByToken(token: string | undefined | null) {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true, admin: true },
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;
  return session;
}

export async function adminFromToken(token: string | undefined | null) {
  const session = await sessionByToken(token);
  if (!session?.admin || !session.admin.isActive) return null;
  return session.admin;
}

export async function memberFromToken(token: string | undefined | null) {
  const session = await sessionByToken(token);
  if (!session?.user || session.user.status !== "ACTIVE" || session.user.deletionRequestedAt) return null;
  return session.user;
}
