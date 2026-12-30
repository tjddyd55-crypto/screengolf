import "server-only";
import { compare, hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { validateAdminPassword } from "@/server/auth/admin";

const HASH_FORMAT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

// Safe for Railway shell output: no password, hash, token, DB URL or env values.
export async function diagnoseAdmin(username?: string) {
  const configuredName = process.env.DEMO_ADMIN_USERNAME?.trim() ?? "";
  const targetName = username?.trim() || configuredName;
  const count = await prisma.adminUser.count();
  const configured = configuredName ? await prisma.adminUser.findUnique({ where: { username: configuredName } }) : null;
  const target = username?.trim()
    ? await prisma.adminUser.findUnique({ where: { username: targetName } })
    : configured ?? (count === 1 ? await prisma.adminUser.findFirst() : null);
  const configuredPassword = process.env.DEMO_ADMIN_PASSWORD;
  const hashValid = Boolean(target && HASH_FORMAT.test(target.passwordHash));
  const configuredPasswordMatches = configured && configuredPassword !== undefined && HASH_FORMAT.test(configured.passwordHash)
    ? await compare(configuredPassword, configured.passwordHash).catch(() => false)
    : null;
  return {
    adminCount: count,
    accounts: await prisma.adminUser.findMany({
      select: { username: true, isActive: true, failedAttempts: true, lockedUntil: true, passwordHash: true },
      orderBy: { username: "asc" },
    }).then(rows => rows.map(row => ({ username: row.username, active: row.isActive, passwordHashValid: HASH_FORMAT.test(row.passwordHash), failedAttempts: row.failedAttempts, locked: Boolean(row.lockedUntil && row.lockedUntil.getTime() > Date.now()) }))),
    environmentUsernameConfigured: Boolean(configuredName),
    environmentUsernameMatchesAccount: Boolean(configured),
    environmentPasswordConfigured: configuredPassword !== undefined && configuredPassword.length > 0,
    environmentPasswordMatchesHash: configuredPasswordMatches,
    targetFound: Boolean(target),
    targetUsername: target?.username ?? null,
    passwordHashValid: hashValid,
    active: target?.isActive ?? null,
    failedAttempts: target?.failedAttempts ?? null,
    locked: target?.lockedUntil ? target.lockedUntil.getTime() > Date.now() : false,
    lastLoginAt: target?.lastLoginAt?.toISOString() ?? null,
  };
}

// Trusted Railway shell only. Never expose this as an unauthenticated server action/API.
// No account creation, seed, environment-password synchronization or application-data deletion.
export async function resetExistingAdminPassword(input: {
  username: string; password: string; confirmation: string; expectedUpdatedAt: Date;
}): Promise<Result<true>> {
  const passwordError = validateAdminPassword(input.password);
  if (passwordError) return fail("PASSWORD", passwordError);
  if (Buffer.byteLength(input.password, "utf8") > 72) return fail("PASSWORD", "비밀번호는 UTF-8 기준 72바이트 이내로 입력해 주세요.");
  if (input.password !== input.confirmation) return fail("PASSWORD", "새 비밀번호 확인이 일치하지 않습니다.");
  const passwordHash = await hash(input.password, 12);
  return prisma.$transaction(async tx => {
    const admin = await tx.adminUser.findUnique({ where: { username: input.username.trim() } });
    if (!admin) return fail("ACCOUNT", "기존 관리자 계정을 찾지 못했습니다. 새 계정은 만들지 않습니다.");
    if (!admin.isActive) return fail("INACTIVE", "비활성 관리자입니다. 비밀번호 복구로 활성화하지 않습니다.");
    // Compare-and-set prevents concurrent changes from being overwritten.
    const changed = await tx.adminUser.updateMany({
      where: { id: admin.id, isActive: true, updatedAt: input.expectedUpdatedAt },
      data: { passwordHash, failedAttempts: 0, lockedUntil: null },
    });
    if (changed.count !== 1) return fail("CONFLICT", "계정 상태가 변경되었습니다. 진단부터 다시 실행해 주세요.");
    await tx.session.deleteMany({ where: { adminId: admin.id } });
    await tx.adminAuditLog.create({ data: { adminId: admin.id, action: "ADMIN_PASSWORD_RECOVERY", entityType: "AdminUser", entityId: admin.id } });
    return ok(true);
  });
}
