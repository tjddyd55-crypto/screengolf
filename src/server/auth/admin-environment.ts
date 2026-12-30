import "server-only";
import { compare, hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { validateAdminPassword, validateAdminUsername } from "@/server/auth/admin";
import { isDemoEnvironmentAllowed } from "@/lib/app-env";

const BINDING_KEY = "admin-environment-account";
type Environment = { DEMO_ADMIN_USERNAME?: string; DEMO_ADMIN_PASSWORD?: string; APP_ENV?: string };

/** Startup only: the Railway environment controls one existing account, never creates one. */
export async function syncAdminEnvironment(env: Environment = { DEMO_ADMIN_USERNAME: process.env.DEMO_ADMIN_USERNAME, DEMO_ADMIN_PASSWORD: process.env.DEMO_ADMIN_PASSWORD, APP_ENV: process.env.APP_ENV }): Promise<Result<{ status: "skipped" | "unchanged" | "updated" }>> {
  if (!isDemoEnvironmentAllowed({ APP_ENV: env.APP_ENV ?? process.env.APP_ENV })) {
    return ok({ status: "skipped" });
  }
  const username = (env.DEMO_ADMIN_USERNAME ?? "").trim();
  const password = env.DEMO_ADMIN_PASSWORD ?? "";
  if (!username && !password) return ok({ status: "skipped" });
  if (!username || !password) return fail("CONFIG", "관리자 환경변수의 아이디와 비밀번호를 모두 설정해 주세요.");
  const usernameError = validateAdminUsername(username);
  if (usernameError) return fail("CONFIG", usernameError);
  const passwordError = validateAdminPassword(password);
  if (passwordError) return fail("CONFIG", passwordError);
  if (Buffer.byteLength(password, "utf8") > 72) return fail("CONFIG", "관리자 환경변수 비밀번호는 UTF-8 기준 72바이트 이내여야 합니다.");

  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('gaja-admin-environment-sync'))::text`;
    const binding = await tx.appSetting.findUnique({ where: { key: BINDING_KEY } });
    const bindingValue = binding?.value as { adminId?: unknown } | undefined;
    let admin;
    if (binding) {
      if (typeof bindingValue?.adminId !== "string") return fail("BINDING", "관리자 환경변수 연결 기록을 확인해 주세요.");
      admin = await tx.adminUser.findUnique({ where: { id: bindingValue.adminId } });
      if (!admin) return fail("ACCOUNT", "연결된 기존 관리자 계정이 없습니다. 새 계정은 만들지 않습니다.");
    } else {
      const count = await tx.adminUser.count();
      admin = count === 1
        ? await tx.adminUser.findFirst()
        : await tx.adminUser.findUnique({ where: { username } });
      if (!admin) return fail("ACCOUNT", "환경변수에 연결할 기존 관리자를 식별하지 못했습니다. 계정 수와 아이디를 확인해 주세요. 새 계정은 만들지 않습니다.");
    }
    await tx.$queryRaw`SELECT "id" FROM "AdminUser" WHERE "id" = ${admin.id} FOR UPDATE`;
    // Re-read after locking to avoid undoing a concurrent account deactivation.
    admin = await tx.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    if (!admin.isActive) return fail("INACTIVE", "연결 대상 관리자가 비활성 상태입니다. 환경변수로 활성화하지 않습니다.");
    const collision = await tx.adminUser.findUnique({ where: { username }, select: { id: true } });
    if (collision && collision.id !== admin.id) return fail("CONFLICT", "환경변수 아이디가 다른 관리자 계정에서 사용 중입니다.");
    const samePassword = await compare(password, admin.passwordHash).catch(() => false);
    const changed = admin.username !== username || !samePassword;
    if (changed) {
      await tx.adminUser.update({ where: { id: admin.id }, data: {
        username,
        ...(!samePassword ? { passwordHash: await hash(password, 12) } : {}),
        failedAttempts: 0,
        lockedUntil: null,
      } });
      await tx.session.deleteMany({ where: { adminId: admin.id } });
      await tx.adminAuditLog.create({ data: { adminId: admin.id, action: "ADMIN_ENVIRONMENT_SYNC", entityType: "AdminUser", entityId: admin.id } });
    }
    if (!binding) await tx.appSetting.create({ data: { key: BINDING_KEY, value: { adminId: admin.id } } });
    return ok({ status: changed ? "updated" : "unchanged" });
  }, { timeout: 15_000 });
}
