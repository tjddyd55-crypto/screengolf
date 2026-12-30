import "server-only";
import { prisma } from "@/lib/prisma";

function normalizeName(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

export async function findSuspectedDuplicateClubs(clubId: string) {
  const club = await prisma.club.findUnique({ where: { id: clubId } });
  if (!club) return [];
  const others = await prisma.club.findMany({
    where: { id: { not: clubId }, status: { not: "REJECTED" } },
    select: { id: true, name: true, representativeName: true, applicationPhone: true, contactInfo: true, status: true },
    take: 200,
  });
  const name = normalizeName(club.name);
  const phone = club.applicationPhone || club.contactInfo;
  return others.filter((other) => {
    const samePhone = Boolean(phone) && (other.applicationPhone === phone || other.contactInfo === phone);
    const sameName = normalizeName(other.name) === name;
    const similarName = name.length >= 2 && (normalizeName(other.name).includes(name) || name.includes(normalizeName(other.name)));
    return samePhone || sameName || similarName;
  });
}
