import "server-only";
import { compare, hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { timingSafeStringEqual } from "@/lib/crypto";
import { getSettings, updateSettings } from "@/server/settings";
import { writeAudit } from "@/server/audit";

const LOCK_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;

export function validateAdminPassword(password: string): string | null {
  if (password.length < 10) return "비밀번호는 10자 이상이어야 합니다.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "비밀번호에 영문과 숫자를 모두 포함해 주세요.";
  return null;
}

export function validateAdminUsername(username: string): string | null {
  if (!/^[a-z0-9_]{4,32}$/.test(username)) return "아이디는 영문 소문자, 숫자, 밑줄 4~32자입니다.";
  return null;
}

export async function bootstrapAdmin(input: {
  token: string;
  username: string;
  password: string;
  name: string;
}): Promise<Result<{ id: string }>> {
  const expected = process.env.ADMIN_BOOTSTRAP_TOKEN?.trim() ?? "";
  if (!expected) return fail("DISABLED", "관리자 초기 설정이 비활성화되어 있습니다.");
  if (!timingSafeStringEqual(input.token, expected)) return fail("TOKEN", "초기화 토큰이 올바르지 않습니다.");
  const usernameError = validateAdminUsername(input.username);
  if (usernameError) return fail("USERNAME", usernameError);
  const passwordError = validateAdminPassword(input.password);
  if (passwordError) return fail("PASSWORD", passwordError);
  if (input.name.trim().length < 2) return fail("NAME", "관리자 이름을 입력해 주세요.");

  const settings = await getSettings();
  if (settings.adminBootstrapCompleted) return fail("DONE", "이미 관리자 초기화가 완료되었습니다.");

  try {
    const created = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gaja-admin-bootstrap'))`;
      const count = await tx.adminUser.count();
      if (count > 0) return null;
      const admin = await tx.adminUser.create({
        data: {
          username: input.username,
          passwordHash: await hash(input.password, 12),
          name: input.name.trim(),
        },
      });
      const next = { ...settings, adminBootstrapCompleted: true };
      await tx.appSetting.upsert({
        where: { key: "app" },
        create: { key: "app", value: next },
        update: { value: next },
      });
      return admin;
    });
    if (!created) return fail("DONE", "이미 관리자 계정이 있습니다.");
    await writeAudit({ adminId: created.id, action: "ADMIN_BOOTSTRAP", entityType: "AdminUser", entityId: created.id });
    return ok({ id: created.id });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && (error as { code: string }).code === "P2002") {
      return fail("USERNAME", "이미 사용 중인 아이디입니다.");
    }
    throw error;
  }
}

export async function loginAdmin(input: { username: string; password: string }): Promise<Result<{ id: string; name: string }>> {
  const admin = await prisma.adminUser.findUnique({ where: { username: input.username.trim() } });
  if (!admin || !admin.isActive) return fail("LOGIN", "아이디 또는 비밀번호가 올바르지 않습니다.");
  if (admin.lockedUntil && admin.lockedUntil.getTime() > Date.now()) {
    const minutes = Math.max(1, Math.ceil((admin.lockedUntil.getTime() - Date.now()) / 60000));
    return fail("LOCKED", `로그인 시도가 많아 ${minutes}분 후 다시 시도해 주세요.`);
  }
  const matched = await compare(input.password, admin.passwordHash);
  if (!matched) {
    const failedAttempts = admin.failedAttempts + 1;
    const locked = failedAttempts >= MAX_FAILS;
    await prisma.adminUser.update({
      where: { id: admin.id },
      data: {
        failedAttempts: locked ? 0 : failedAttempts,
        lockedUntil: locked ? new Date(Date.now() + LOCK_MS) : null,
      },
    });
    return fail("LOGIN", "아이디 또는 비밀번호가 올바르지 않습니다.");
  }
  await prisma.adminUser.update({
    where: { id: admin.id },
    data: { failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
  });
  return ok({ id: admin.id, name: admin.name });
}

export async function markBootstrapClosed(): Promise<void> {
  await updateSettings({ adminBootstrapCompleted: true });
}

export async function changeAdminPassword(input: {
  adminId: string;
  currentPassword: string;
  nextPassword: string;
  confirmation: string;
}): Promise<Result<true>> {
  const passwordError = validateAdminPassword(input.nextPassword);
  if (passwordError) return fail("PASSWORD", passwordError);
  if (input.nextPassword !== input.confirmation) return fail("PASSWORD", "새 비밀번호 확인이 일치하지 않습니다.");
  const admin = await prisma.adminUser.findUnique({ where: { id: input.adminId } });
  if (!admin?.isActive) return fail("FORBIDDEN", "관리자만 비밀번호를 바꿀 수 있습니다.");
  const matched = await compare(input.currentPassword, admin.passwordHash);
  if (!matched) return fail("LOGIN", "현재 비밀번호가 올바르지 않습니다.");
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({
      where: { id: admin.id },
      data: { passwordHash: await hash(input.nextPassword, 12), failedAttempts: 0, lockedUntil: null },
    });
    await tx.session.deleteMany({ where: { adminId: admin.id } });
    await tx.adminAuditLog.create({ data: { adminId: admin.id, action: "ADMIN_PASSWORD_CHANGE", entityType: "AdminUser", entityId: admin.id } });
  });
  return ok(true);
}
