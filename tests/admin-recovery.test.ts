import { randomBytes } from "node:crypto";
import { hash, compare } from "bcryptjs";
import { beforeEach, afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { diagnoseAdmin, resetExistingAdminPassword } from "@/server/auth/admin-recovery";
import { loginAdmin } from "@/server/auth/admin";

const originalName = process.env.DEMO_ADMIN_USERNAME;
const originalPassword = process.env.DEMO_ADMIN_PASSWORD;
const password = () => `A9${randomBytes(18).toString("hex")}`;
async function account() {
  const old = password();
  const admin = await prisma.adminUser.create({ data: { username: "recovery_admin", name: "복구검증", passwordHash: await hash(old, 12) } });
  return { admin, old };
}
beforeEach(async () => {
  // Local dedicated test DB only; never run this against Railway data.
  await prisma.$executeRawUnsafe('TRUNCATE "AdminUser", "User", "Club" CASCADE');
  delete process.env.DEMO_ADMIN_USERNAME;
  delete process.env.DEMO_ADMIN_PASSWORD;
});
afterEach(() => {
  if (originalName === undefined) delete process.env.DEMO_ADMIN_USERNAME; else process.env.DEMO_ADMIN_USERNAME = originalName;
  if (originalPassword === undefined) delete process.env.DEMO_ADMIN_PASSWORD; else process.env.DEMO_ADMIN_PASSWORD = originalPassword;
});

describe("기존 관리자 안전 진단과 셸 복구", () => {
  it("Variables 값 변경은 기존 해시를 바꾸지 않으며 진단은 값·해시를 노출하지 않는다", async () => {
    const { admin, old } = await account();
    const variablePassword = password();
    process.env.DEMO_ADMIN_USERNAME = admin.username;
    process.env.DEMO_ADMIN_PASSWORD = variablePassword;
    const result = await diagnoseAdmin();
    expect(result).toMatchObject({ adminCount: 1, environmentUsernameMatchesAccount: true, environmentPasswordMatchesHash: false, passwordHashValid: true, active: true, locked: false });
    const output = JSON.stringify(result);
    for (const secret of [old, variablePassword, admin.passwordHash]) expect(output.includes(secret)).toBe(false);
    expect((await loginAdmin({ username: admin.username, password: variablePassword })).ok).toBe(false);
    expect((await loginAdmin({ username: admin.username, password: old })).ok).toBe(true);
    process.env.DEMO_ADMIN_PASSWORD = old;
    expect((await diagnoseAdmin()).environmentPasswordMatchesHash).toBe(true);
  });

  it("계정 없음·Variables 아이디 불일치·손상된 해시를 구별한다", async () => {
    process.env.DEMO_ADMIN_USERNAME = "not_stored";
    expect(await diagnoseAdmin()).toMatchObject({ adminCount: 0, environmentUsernameMatchesAccount: false, targetFound: false });
    await prisma.adminUser.create({ data: { username: "actual_admin", passwordHash: "invalid", name: "관리자" } });
    expect(await diagnoseAdmin("actual_admin")).toMatchObject({ adminCount: 1, environmentUsernameMatchesAccount: false, targetFound: true, passwordHashValid: false });
    expect(await diagnoseAdmin()).toMatchObject({ targetFound: true, targetUsername: "actual_admin", passwordHashValid: false });
  });

  it("잠긴 기존 계정만 재설정하고 실제 로그인, 다른 데이터·세션 보존을 검증한다", async () => {
    const { admin, old } = await account();
    const other = await prisma.adminUser.create({ data: { username: "other_admin", passwordHash: "unchanged", name: "다른관리자" } });
    const member = await prisma.user.create({ data: { name: "회원", nickname: "회원", phone: "01085670123" } });
    const club = await prisma.club.create({ data: { name: "보존모임", description: "유지", representativeName: "운영진", contactInfo: member.phone, primaryDays: "", regularMeeting: "", members: { create: { userId: member.id } } } });
    const locked = await prisma.adminUser.update({ where: { id: admin.id }, data: { failedAttempts: 4, lockedUntil: new Date(Date.now() + 900_000) } });
    await prisma.session.createMany({ data: [
      { tokenHash: randomBytes(32).toString("hex"), adminId: admin.id, expiresAt: new Date(Date.now() + 900_000) },
      { tokenHash: randomBytes(32).toString("hex"), adminId: other.id, expiresAt: new Date(Date.now() + 900_000) },
      { tokenHash: randomBytes(32).toString("hex"), userId: member.id, expiresAt: new Date(Date.now() + 900_000) },
    ] });
    const before = { member: await prisma.user.findUnique({ where: { id: member.id } }), club: await prisma.club.findUnique({ where: { id: club.id }, include: { members: true } }) };
    expect((await diagnoseAdmin(admin.username)).locked).toBe(true);
    const next = password();
    expect((await resetExistingAdminPassword({ username: admin.username, password: next, confirmation: next, expectedUpdatedAt: locked.updatedAt })).ok).toBe(true);
    const stored = await prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    expect(stored).toMatchObject({ failedAttempts: 0, lockedUntil: null });
    expect(await compare(next, stored.passwordHash)).toBe(true);
    expect(await compare(old, stored.passwordHash)).toBe(false);
    expect(await prisma.adminUser.count()).toBe(2);
    expect(await prisma.session.count({ where: { adminId: admin.id } })).toBe(0);
    expect(await prisma.session.count({ where: { adminId: other.id } })).toBe(1);
    expect(await prisma.session.count({ where: { userId: member.id } })).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: member.id } })).toEqual(before.member);
    expect(await prisma.club.findUnique({ where: { id: club.id }, include: { members: true } })).toEqual(before.club);
    expect((await loginAdmin({ username: admin.username, password: next })).ok).toBe(true);
    expect((await prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } })).lastLoginAt).not.toBeNull();
    const log = await prisma.adminAuditLog.findFirstOrThrow({ where: { action: "ADMIN_PASSWORD_RECOVERY" } });
    for (const secret of [next, old, stored.passwordHash]) expect(JSON.stringify(log).includes(secret)).toBe(false);
  });

  it("없는 관리자·비활성 계정은 생성·활성화하지 않는다", async () => {
    const next = password();
    expect((await resetExistingAdminPassword({ username: "missing", password: next, confirmation: next, expectedUpdatedAt: new Date() })).ok).toBe(false);
    expect(await prisma.adminUser.count()).toBe(0);
    const { admin } = await account();
    const inactive = await prisma.adminUser.update({ where: { id: admin.id }, data: { isActive: false } });
    expect((await resetExistingAdminPassword({ username: admin.username, password: next, confirmation: next, expectedUpdatedAt: inactive.updatedAt })).ok).toBe(false);
    expect(await prisma.adminUser.findUnique({ where: { id: admin.id } })).toEqual(inactive);
  });

  it("확인 불일치·짧은 값·bcrypt 바이트 상한 초과는 저장하지 않는다", async () => {
    const { admin } = await account();
    for (const [next, confirmation] of [["short", "short"], [password(), password()], ["A9" + "가".repeat(24), "A9" + "가".repeat(24)]]) {
      expect((await resetExistingAdminPassword({ username: admin.username, password: next, confirmation, expectedUpdatedAt: admin.updatedAt })).ok).toBe(false);
    }
    expect(await prisma.adminUser.findUnique({ where: { id: admin.id } })).toEqual(admin);
  });

  it("동시 복구나 진단 이후 계정 변경은 이전 상태를 덮어쓰지 않는다", async () => {
    const { admin } = await account();
    const first = password(), second = password();
    const results = await Promise.all([first, second].map(next => resetExistingAdminPassword({ username: admin.username, password: next, confirmation: next, expectedUpdatedAt: admin.updatedAt })));
    expect(results.filter(result => result.ok)).toHaveLength(1);
    expect(await prisma.adminAuditLog.count({ where: { action: "ADMIN_PASSWORD_RECOVERY" } })).toBe(1);
  });

  it("5번 실패 잠금과 정상 비밀번호 인증을 구분하고 복구 후 다시 로그인한다", async () => {
    const { admin, old } = await account();
    for (let n = 0; n < 5; n++) expect((await loginAdmin({ username: admin.username, password: password() })).ok).toBe(false);
    expect(await loginAdmin({ username: admin.username, password: old })).toMatchObject({ ok: false, code: "LOCKED" });
    const locked = await prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    const next = password();
    expect((await resetExistingAdminPassword({ username: admin.username, password: next, confirmation: next, expectedUpdatedAt: locked.updatedAt })).ok).toBe(true);
    expect((await loginAdmin({ username: admin.username, password: next })).ok).toBe(true);
  });
});
