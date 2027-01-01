import "server-only";
import { kstMonthKey, kstMonthRange } from "@/lib/kst";
import { prisma } from "@/lib/prisma";

export const CHECKIN_COUNT_LABEL = "체크인 횟수";

export function operationalCheckInWhere(extra: Record<string, unknown> = {}) {
  return {
    cancelledAt: null,
    isTest: false,
    user: { isTest: false, isDemo: false },
    ...extra,
  };
}

export async function clubMonthCheckins(clubId: string, month = kstMonthKey()): Promise<number> {
  return prisma.checkIn.count({
    where: operationalCheckInWhere({ clubId, kstDate: { startsWith: month } }),
  });
}

export async function memberMonthCheckins(userId: string, month = kstMonthKey()): Promise<number> {
  return prisma.checkIn.count({
    where: operationalCheckInWhere({ userId, kstDate: { startsWith: month } }),
  });
}

export async function clubCumulativeCheckins(clubId: string): Promise<number> {
  return prisma.checkIn.count({ where: operationalCheckInWhere({ clubId }) });
}

export async function generalMemberMonthCheckins(month = kstMonthKey()): Promise<number> {
  return prisma.checkIn.count({
    where: operationalCheckInWhere({ clubId: null, kstDate: { startsWith: month } }),
  });
}

export async function clubDailyCheckins(clubId: string, month = kstMonthKey()) {
  const rows = await prisma.checkIn.groupBy({
    by: ["kstDate"],
    where: operationalCheckInWhere({ clubId, kstDate: { startsWith: month } }),
    _count: { _all: true },
    orderBy: { kstDate: "asc" },
  });
  return rows.map((row) => ({ date: row.kstDate, count: row._count._all }));
}

export async function clubMemberMonthCheckins(clubId: string, month = kstMonthKey()) {
  const rows = await prisma.checkIn.groupBy({
    by: ["userId"],
    where: operationalCheckInWhere({ clubId, kstDate: { startsWith: month } }),
    _count: { _all: true },
  });
  return rows.map((row) => ({ userId: row.userId, count: row._count._all }));
}

export async function clubYearMonthly(clubId: string, year: number) {
  const months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
  const counts = await Promise.all(months.map((month) => clubMonthCheckins(clubId, month)));
  return months.map((month, index) => ({ month, count: counts[index] ?? 0 }));
}

export async function rankingForMonth(month = kstMonthKey()) {
  const clubs = await prisma.club.findMany({
    where: { status: { in: ["ACTIVE", "SUSPENDED"] }, isTest: false, isDemo: false },
    select: { id: true, name: true, displayKey: true, displayPublic: true, status: true },
  });
  const counts = await prisma.checkIn.groupBy({
    by: ["clubId"],
    where: operationalCheckInWhere({ clubId: { not: null }, kstDate: { startsWith: month } }),
    _count: { _all: true },
  });
  const countMap = new Map(counts.map((row) => [row.clubId, row._count._all]));
  const ranked = clubs
    .map((club) => ({ ...club, checkins: countMap.get(club.id) ?? 0 }))
    .sort((left, right) => right.checkins - left.checkins || left.name.localeCompare(right.name, "ko"));
  let lastCount = Number.POSITIVE_INFINITY;
  let lastRank = 0;
  return ranked.map((club, index) => {
    const rank = club.checkins === lastCount ? lastRank : index + 1;
    lastCount = club.checkins;
    lastRank = rank;
    return { ...club, rank };
  });
}

export function monthBounds(month: string) {
  const [year, mon] = month.split("-").map(Number);
  return kstMonthRange(year, mon);
}

export async function clubPeriodCheckins(clubId: string, from: string, to: string): Promise<number> {
  return prisma.checkIn.count({
    where: operationalCheckInWhere({ clubId, kstDate: { gte: from, lte: to } }),
  });
}

export async function dashboardMetrics() {
  const month = kstMonthKey();
  const [year, mon] = month.split("-").map(Number);
  const prev = mon === 1 ? `${year - 1}-12` : `${year}-${String(mon - 1).padStart(2, "0")}`;
  const today = (await import("@/lib/kst")).kstDateString();
  const [members, clubs, activeClubs, pendingClubs, todayCount, monthCount, lastMonthCount, pendingPayouts, achievedClubs] = await Promise.all([
    prisma.user.count({ where: { deletionRequestedAt: null, isTest: false } }),
    prisma.club.count({ where: { isTest: false } }),
    prisma.club.count({ where: { status: "ACTIVE", isTest: false } }),
    prisma.club.count({ where: { status: "PENDING", isTest: false } }),
    prisma.checkIn.count({ where: operationalCheckInWhere({ kstDate: today }) }),
    prisma.checkIn.count({ where: operationalCheckInWhere({ kstDate: { startsWith: month } }) }),
    prisma.checkIn.count({ where: operationalCheckInWhere({ kstDate: { startsWith: prev } }) }),
    prisma.rewardAchievement.count({ where: { status: "PENDING_PAYOUT" } }),
    prisma.rewardAchievement.groupBy({ by: ["clubId"], where: { periodKey: month, status: { in: ["ACHIEVED", "PENDING_PAYOUT", "PAID"] } } }).then((rows) => rows.length),
  ]);
  return { members, clubs, activeClubs, pendingClubs, todayCount, monthCount, lastMonthCount, pendingPayouts, achievedClubs, month, prev };
}
