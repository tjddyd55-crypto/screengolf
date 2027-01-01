import "server-only";
import type { Prisma, RewardAchievementStatus, RewardConfirmMode, RewardPayoutMode, RewardScope } from "@prisma/client";
import { kstDateString, kstMonthKey, kstMonthRange } from "@/lib/kst";
import { isUniqueViolation, prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { clubMonthCheckins, rankingForMonth } from "@/server/performance";
import { countActiveMembers } from "@/server/clubs";

export const REWARD_STATUS_LABEL: Record<RewardAchievementStatus, string> = {
  IN_PROGRESS: "진행 중",
  ACHIEVED: "목표 달성",
  PENDING_PAYOUT: "지급 대기",
  PAID: "지급 완료",
  CANCELLED: "지급 취소",
  EXPIRED: "유효기간 만료",
};

export type RewardTierInput = {
  targetCount: number;
  rewardName: string;
  description?: string;
  quantity?: number;
  validityDays?: number | null;
  imageId?: string | null;
};

export type RewardEventInput = {
  title: string;
  startsOn: string;
  endsOn: string;
  applyMonth?: string | null;
  scope: RewardScope;
  clubIds?: string[];
  minActiveMembers: number;
  payoutMode: RewardPayoutMode;
  confirmMode: RewardConfirmMode;
  allowDuplicate: boolean;
  displayPublic: boolean;
  isActive: boolean;
  tiers: RewardTierInput[];
};

function snapshotOf(event: { title: string; payoutMode: RewardPayoutMode; confirmMode: RewardConfirmMode; minActiveMembers: number }, tier: { targetCount: number; rewardName: string; quantity: number; validityDays: number | null; description: string }) {
  return {
    eventTitle: event.title,
    payoutMode: event.payoutMode,
    confirmMode: event.confirmMode,
    minActiveMembers: event.minActiveMembers,
    targetCount: tier.targetCount,
    rewardName: tier.rewardName,
    quantity: tier.quantity,
    validityDays: tier.validityDays,
    description: tier.description,
  };
}

export async function saveRewardEvent(adminId: string, input: RewardEventInput, eventId?: string): Promise<Result<{ id: string }>> {
  const admin = await prisma.adminUser.findUnique({ where: { id: adminId } });
  if (!admin?.isActive) return fail("FORBIDDEN", "관리자만 상품 정책을 저장할 수 있습니다.");
  if (input.title.trim().length < 2) return fail("TITLE", "이벤트명을 입력해 주세요.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startsOn) || !/^\d{4}-\d{2}-\d{2}$/.test(input.endsOn)) return fail("DATE", "적용 기간을 확인해 주세요.");
  if (input.tiers.length === 0) return fail("TIER", "상품 단계를 하나 이상 입력해 주세요.");
  for (const tier of input.tiers) {
    if (!Number.isFinite(tier.targetCount) || tier.targetCount < 1) return fail("TIER", "목표 체크인 횟수를 확인해 주세요.");
    if (tier.rewardName.trim().length < 1) return fail("TIER", "상품명을 입력해 주세요.");
  }
  const data = {
    title: input.title.trim(),
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    applyMonth: input.applyMonth?.trim() || null,
    scope: input.scope,
    minActiveMembers: Math.max(1, Math.round(input.minActiveMembers)),
    payoutMode: input.payoutMode,
    confirmMode: input.confirmMode,
    allowDuplicate: input.allowDuplicate,
    displayPublic: input.displayPublic,
    isActive: input.isActive,
  };
  const saved = await prisma.$transaction(async (tx) => {
    const event = eventId
      ? await tx.rewardEvent.update({ where: { id: eventId }, data })
      : await tx.rewardEvent.create({ data });
    await tx.rewardEventClub.deleteMany({ where: { eventId: event.id } });
    if (input.scope === "SELECTED" && input.clubIds?.length) {
      await tx.rewardEventClub.createMany({ data: input.clubIds.map((clubId) => ({ eventId: event.id, clubId })) });
    }
    const existingAchievements = eventId ? await tx.rewardAchievement.count({ where: { eventId: event.id } }) : 0;
    if (!eventId || existingAchievements === 0) {
      if (eventId) await tx.rewardTier.deleteMany({ where: { eventId: event.id } });
      await tx.rewardTier.createMany({
        data: input.tiers.map((tier, index) => ({
          eventId: event.id,
          targetCount: Math.round(tier.targetCount),
          rewardName: tier.rewardName.trim(),
          description: (tier.description ?? "").trim(),
          quantity: Math.max(1, Math.round(tier.quantity ?? 1)),
          validityDays: tier.validityDays ?? null,
          imageId: tier.imageId ?? null,
          sortOrder: index,
        })),
      });
    }
    return event;
  });
  return ok({ id: saved.id });
}

function eventApplies(event: { isActive: boolean; startsOn: string; endsOn: string; applyMonth: string | null; scope: RewardScope; clubs: { clubId: string }[] }, clubId: string, month: string, today: string): boolean {
  if (!event.isActive) return false;
  if (today < event.startsOn || today > event.endsOn) return false;
  if (event.applyMonth && event.applyMonth !== month) return false;
  if (event.scope === "SELECTED" && !event.clubs.some((row) => row.clubId === clubId)) return false;
  return true;
}

export async function recordClubCheckinProgress(clubId: string, kstDate: string): Promise<void> {
  const month = kstDate.slice(0, 7);
  const today = kstDateString();
  const club = await prisma.club.findUnique({ where: { id: clubId } });
  if (!club || club.status !== "ACTIVE" || club.isTest) return;
  const activeCount = await countActiveMembers(clubId);
  const checkins = await clubMonthCheckins(clubId, month);
  const events = await prisma.rewardEvent.findMany({
    where: { isActive: true },
    include: { tiers: { orderBy: { targetCount: "asc" } }, clubs: true },
  });
  for (const event of events) {
    if (!eventApplies(event, clubId, month, today)) continue;
    if (activeCount < event.minActiveMembers) continue;
    const reached = event.tiers.filter((tier) => checkins >= tier.targetCount);
    if (reached.length === 0) continue;
    const chosen = event.payoutMode === "HIGHEST_ONLY" ? [reached[reached.length - 1]!] : reached;
    for (const tier of chosen) {
      await createAchievement({ clubId, event, tier, month, checkins });
    }
    if (event.payoutMode === "HIGHEST_ONLY") {
      const highest = reached[reached.length - 1]!;
      await prisma.rewardAchievement.updateMany({
        where: {
          clubId,
          eventId: event.id,
          periodKey: month,
          tierId: { not: highest.id },
          status: { in: ["ACHIEVED", "PENDING_PAYOUT"] },
        },
        data: { status: "CANCELLED" },
      });
    }
  }
}

async function createAchievement(input: {
  clubId: string;
  event: { id: string; title: string; payoutMode: RewardPayoutMode; confirmMode: RewardConfirmMode; minActiveMembers: number };
  tier: { id: string; targetCount: number; rewardName: string; quantity: number; validityDays: number | null; description: string };
  month: string;
  checkins: number;
}) {
  const status: RewardAchievementStatus = input.event.confirmMode === "INSTANT" ? "PENDING_PAYOUT" : "ACHIEVED";
  const expiresAt = input.tier.validityDays ? new Date(Date.now() + input.tier.validityDays * 24 * 60 * 60 * 1000) : null;
  try {
    await prisma.rewardAchievement.create({
      data: {
        clubId: input.clubId,
        eventId: input.event.id,
        periodKey: input.month,
        tierId: input.tier.id,
        status,
        achievedCheckins: input.checkins,
        snapshot: snapshotOf(input.event, input.tier) as Prisma.InputJsonValue,
        expiresAt,
      },
    });
    const { publishDisplayAchievement } = await import("@/server/display-events");
    await publishDisplayAchievement({
      clubId: input.clubId,
      monthCheckins: input.checkins,
      rewardName: input.tier.rewardName,
      tierTarget: input.tier.targetCount,
    }).catch(() => undefined);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
}

export async function confirmMonthClose(adminId: string, month: string): Promise<Result<{ updated: number }>> {
  const admin = await prisma.adminUser.findUnique({ where: { id: adminId } });
  if (!admin?.isActive) return fail("FORBIDDEN", "관리자만 월 마감 확정을 할 수 있습니다.");
  const result = await prisma.rewardAchievement.updateMany({
    where: { periodKey: month, status: "ACHIEVED", event: { confirmMode: "MONTH_CLOSE" } },
    data: { status: "PENDING_PAYOUT" },
  });
  return ok({ updated: result.count });
}

export async function markExpiredRewards(now = new Date()): Promise<number> {
  const result = await prisma.rewardAchievement.updateMany({
    where: { expiresAt: { lte: now }, status: { in: ["ACHIEVED", "PENDING_PAYOUT"] } },
    data: { status: "EXPIRED" },
  });
  return result.count;
}

export async function payReward(input: { adminId: string; achievementId: string; recipientName: string; memo?: string }): Promise<Result<{ payoutId: string }>> {
  const admin = await prisma.adminUser.findUnique({ where: { id: input.adminId } });
  if (!admin?.isActive) return fail("FORBIDDEN", "관리자만 상품을 지급할 수 있습니다.");
  if (input.recipientName.trim().length < 1) return fail("NAME", "지급 대상자를 입력해 주세요.");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RewardAchievement" WHERE "id" = ${input.achievementId} FOR UPDATE`;
    const achievement = await tx.rewardAchievement.findUnique({ where: { id: input.achievementId }, include: { payouts: true, event: true } });
    if (!achievement) return fail("REWARD", "달성 기록을 찾을 수 없습니다.");
    if (achievement.status === "PAID") return fail("PAID", "이미 지급된 상품입니다.");
    if (achievement.status === "CANCELLED" || achievement.status === "EXPIRED") return fail("STATUS", "지급할 수 없는 상태입니다.");
    if (achievement.status === "ACHIEVED" && achievement.event.confirmMode === "MONTH_CLOSE") {
      return fail("WAIT", "월 마감 확정 후에 지급할 수 있습니다.");
    }
    const payout = await tx.rewardPayout.create({
      data: {
        achievementId: achievement.id,
        recipientName: input.recipientName.trim(),
        processedByAdminId: admin.id,
        memo: (input.memo ?? "").trim().slice(0, 300),
      },
    });
    await tx.rewardPayoutHistory.create({ data: { payoutId: payout.id, action: "PAID", adminId: admin.id, detail: { recipientName: input.recipientName.trim() } } });
    await tx.rewardAchievement.update({ where: { id: achievement.id }, data: { status: "PAID" } });
    return ok({ payoutId: payout.id });
  });
}

export async function cancelRewardPayout(input: { adminId: string; payoutId: string; reason: string }): Promise<Result<true>> {
  const admin = await prisma.adminUser.findUnique({ where: { id: input.adminId } });
  if (!admin?.isActive) return fail("FORBIDDEN", "관리자만 지급을 취소할 수 있습니다.");
  if (input.reason.trim().length < 2) return fail("REASON", "취소 사유를 입력해 주세요.");
  return prisma.$transaction(async (tx) => {
    const payout = await tx.rewardPayout.findUnique({ where: { id: input.payoutId } });
    if (!payout) return fail("PAYOUT", "지급 기록을 찾을 수 없습니다.");
    if (payout.cancelledAt) return fail("CANCELLED", "이미 취소된 지급입니다.");
    await tx.rewardPayout.update({
      where: { id: payout.id },
      data: { cancelledAt: new Date(), cancelReason: input.reason.trim().slice(0, 300) },
    });
    await tx.rewardPayoutHistory.create({ data: { payoutId: payout.id, action: "CANCELLED", adminId: admin.id, detail: { reason: input.reason.trim() } } });
    const achievement = await tx.rewardAchievement.findUniqueOrThrow({
      where: { id: payout.achievementId },
      include: { event: true },
    });
    await tx.rewardAchievement.update({
      where: { id: payout.achievementId },
      data: { status: achievement.event.confirmMode === "MONTH_CLOSE" ? "PENDING_PAYOUT" : "ACHIEVED" },
    });
    return ok(true);
  });
}

function progressAsOfDate(month: string): string {
  if (month === kstMonthKey()) return kstDateString();
  const [year, mon] = month.split("-").map(Number);
  return kstDateString(new Date(kstMonthRange(year, mon).end.getTime() - 1));
}

export async function nextRewardProgress(clubId: string, checkins: number, month = kstMonthKey()) {
  const asOf = progressAsOfDate(month);
  const events = await prisma.rewardEvent.findMany({
    where: { isActive: true, displayPublic: true },
    include: { tiers: { orderBy: { targetCount: "asc" } }, clubs: true },
  });
  const applicable = events.filter((event) => eventApplies(event, clubId, month, asOf));
  const tiers = applicable.flatMap((event) => event.tiers);
  const next = tiers.filter((tier) => tier.targetCount > checkins).sort((a, b) => a.targetCount - b.targetCount)[0];
  const achieved = tiers.filter((tier) => checkins >= tier.targetCount).sort((a, b) => a.targetCount - b.targetCount);
  return {
    nextReward: next?.rewardName ?? null,
    nextTarget: next?.targetCount ?? null,
    remaining: next ? next.targetCount - checkins : 0,
    achievedRewards: achieved.map((tier) => tier.rewardName),
    target: next?.targetCount ?? (achieved.at(-1)?.targetCount ?? 0),
  };
}

export async function clubRewardSummary(clubId: string, month = kstMonthKey()) {
  const checkins = await clubMonthCheckins(clubId, month);
  const progress = await nextRewardProgress(clubId, checkins, month);
  const achievements = await prisma.rewardAchievement.findMany({
    where: { clubId, periodKey: month },
    include: { payouts: true, tier: true, event: true },
    orderBy: { achievedAt: "desc" },
  });
  return { checkins, progress, achievements };
}

export async function listAdminRewards(month = kstMonthKey()) {
  await markExpiredRewards();
  return prisma.rewardAchievement.findMany({
    where: { periodKey: month },
    include: { club: true, event: true, tier: true, payouts: { include: { history: true } } },
    orderBy: { achievedAt: "desc" },
  });
}

export { rankingForMonth };
