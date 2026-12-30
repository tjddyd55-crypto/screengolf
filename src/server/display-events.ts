import "server-only";
import { kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { clubMonthCheckins } from "@/server/performance";
import { nextRewardProgress } from "@/server/rewards";

export async function publishDisplayCheckin(clubId: string): Promise<void> {
  const club = await prisma.club.findUnique({
    where: { id: clubId },
    select: { displayKey: true, name: true, displayPublic: true, isTest: true, isDemo: true },
  });
  if (!club || !club.displayPublic || club.isTest || club.isDemo) return;
  const monthCheckins = await clubMonthCheckins(clubId, kstMonthKey());
  const progress = await nextRewardProgress(clubId, monthCheckins);
  await prisma.displayEvent.create({
    data: {
      type: "CHECKIN",
      clubKey: club.displayKey,
      clubName: club.name,
      monthCheckins,
      remainingToNext: progress.remaining,
      rewardName: progress.nextReward,
      tierTarget: progress.nextTarget,
    },
  });
}

export async function publishDisplayAchievement(input: {
  clubId: string;
  monthCheckins: number;
  rewardName: string;
  tierTarget: number;
}): Promise<void> {
  const club = await prisma.club.findUnique({
    where: { id: input.clubId },
    select: { displayKey: true, name: true, displayPublic: true, isTest: true },
  });
  if (!club || !club.displayPublic || club.isTest) return;
  await prisma.displayEvent.create({
    data: {
      type: "ACHIEVEMENT",
      clubKey: club.displayKey,
      clubName: club.name,
      monthCheckins: input.monthCheckins,
      remainingToNext: 0,
      rewardName: input.rewardName,
      tierTarget: input.tierTarget,
    },
  });
}
