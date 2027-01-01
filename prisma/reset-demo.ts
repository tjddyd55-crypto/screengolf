import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function clearDemoData(client: PrismaClient = prisma): Promise<void> {
  const appEnv = (process.env.APP_ENV ?? "").trim().toLowerCase();
  if (!["staging", "development", "test"].includes(appEnv)) {
    throw new Error("데모 데이터 삭제는 staging, development, test에서만 실행합니다.");
  }
  const demoUsers = await client.user.findMany({ where: { isDemo: true }, select: { id: true, phone: true } });
  const userIds = demoUsers.map((user) => user.id);
  await client.benefitClaim.deleteMany({ where: { userId: { in: userIds } } });
  await client.phoneVerification.deleteMany({ where: { phone: { in: demoUsers.map((user) => user.phone) } } });
  await client.tournament.deleteMany({ where: { isDemo: true } });
  await client.announcement.deleteMany({ where: { isDemo: true } });
  const demoItems = await client.inventoryItem.findMany({ where: { isDemo: true }, select: { id: true } });
  const itemIds = demoItems.map((item) => item.id);
  await client.benefitType.deleteMany({ where: { inventoryItemId: { in: itemIds } } });
  await client.inventoryItem.deleteMany({ where: { isDemo: true } });
  await client.qrCode.deleteMany({ where: { isDemo: true } });
  await client.club.deleteMany({ where: { isDemo: true } });
  await client.user.deleteMany({ where: { isDemo: true } });
  const demoAdmin = process.env.DEMO_ADMIN_USERNAME?.trim();
  if (demoAdmin) await client.adminUser.deleteMany({ where: { username: demoAdmin } });
}

async function main(): Promise<void> {
  await clearDemoData();
  console.log("데모 데이터를 삭제했습니다.");
}

const executedDirectly = process.argv[1]?.includes("reset-demo");
if (executedDirectly) {
  main()
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
