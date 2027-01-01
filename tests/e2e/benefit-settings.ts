import type { PrismaClient } from "@prisma/client";

export async function enableDailyBenefitsForTest(prisma: PrismaClient): Promise<void> {
  const row = await prisma.appSetting.findUnique({ where: { key: "app" } });
  const current = row?.value && typeof row.value === "object" ? row.value as Record<string, unknown> : {};
  const value = { ...current, benefitEnabled: true, dailyBenefitLimit: 1 };
  await prisma.appSetting.upsert({
    where: { key: "app" },
    create: { key: "app", value },
    update: { value },
  });
}
