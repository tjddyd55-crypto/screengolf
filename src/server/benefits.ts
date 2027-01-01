import "server-only";
import { kstDateString } from "@/lib/kst";
import { isUniqueViolation, prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { userHasQualifyingClub } from "@/server/clubs";
import { getSettings } from "@/server/settings";

export async function claimBenefit(input: { userId: string; itemId: string }): Promise<Result<{ claimId: string; itemName: string }>> {
  const settings = await getSettings();
  if (!settings.benefitEnabled || settings.dailyBenefitLimit < 1) {
    return fail("PROGRAM", "무료 혜택 프로그램이 잠시 중지되었습니다.");
  }
  const user = await prisma.user.findUnique({ where: { id: input.userId } });
  if (!user || user.status !== "ACTIVE") return fail("USER", "활성 회원만 혜택을 사용할 수 있습니다.");
  const qualified = await userHasQualifyingClub(input.userId);
  if (!qualified) {
    return fail("ELIGIBILITY", "승인된 동호회의 활성 회원이고, 동호회 최소 인원을 충족해야 혜택을 사용할 수 있습니다.");
  }
  const kstDate = kstDateString();
  const checkIn = await prisma.checkIn.findUnique({
    where: { userId_storeId_kstDate: { userId: input.userId, storeId: settings.storeId, kstDate } },
  });
  if (!checkIn) return fail("CHECKIN", "오늘 방문 체크인 후 혜택을 사용할 수 있습니다.");
  if (checkIn.clubId) {
    const club = await prisma.club.findUnique({ where: { id: checkIn.clubId } });
    if (!club || club.status !== "ACTIVE") {
      return fail("CLUB_INACTIVE", "운영 중이 아닌 동호회의 체크인으로는 무료 혜택을 사용할 수 없습니다.");
    }
  }
  const item = await prisma.inventoryItem.findFirst({
    where: { id: input.itemId, isFreeItem: true, isActive: true },
    include: { benefitType: true },
  });
  if (!item) return fail("ITEM", "선택할 수 없는 상품입니다.");

  try {
    const claimId = await prisma.$transaction(async (tx) => {
      const benefitType =
        item.benefitType ??
        (await tx.benefitType.create({
          data: { name: item.name, category: item.category, inventoryItemId: item.id, isActive: true },
        }));
      const claim = await tx.benefitClaim.create({
        data: {
          userId: input.userId,
          storeId: settings.storeId,
          kstDate,
          benefitTypeId: benefitType.id,
          itemName: item.name,
          category: item.category,
          unitCost: item.unitCost,
          clubId: checkIn.clubId,
        },
      });
      const updated = await tx.inventoryItem.update({
        where: { id: item.id },
        data: { quantityOnHand: { decrement: 1 } },
      });
      await tx.inventoryMovement.create({
        data: {
          itemId: item.id,
          type: "BENEFIT_CLAIM",
          quantityDelta: -1,
          quantityAfter: updated.quantityOnHand,
          claimId: claim.id,
          note: "혜택 사용에 따른 예상 차감",
        },
      });
      return claim.id;
    });
    return ok({ claimId, itemName: item.name });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return fail("DUPLICATE", "오늘은 이미 무료 혜택을 사용했습니다. 동호회를 바꿔도 하루 1개만 받을 수 있습니다.");
    }
    throw error;
  }
}

export async function todayClaim(userId: string) {
  const settings = await getSettings();
  return prisma.benefitClaim.findUnique({
    where: { userId_storeId_kstDate: { userId, storeId: settings.storeId, kstDate: kstDateString() } },
  });
}
