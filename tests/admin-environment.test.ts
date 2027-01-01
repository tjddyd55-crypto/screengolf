import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { syncAdminEnvironment } from "@/server/auth/admin-environment";
import { loginAdmin } from "@/server/auth/admin";

const password = () => `A9${randomBytes(16).toString("hex")}`;
async function account(username = "previous_admin") {
  const secret = password();
  return { secret, admin: await prisma.adminUser.create({ data: { username, name: "기존관리자", passwordHash: await hash(secret, 12) } }) };
}
beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "AdminUser", "User", "Club", "AppSetting" CASCADE');
});

describe("환경변수 기반 기존 관리자 동기화", () => {
  it("환경변수가 비어 있으면 건너뛰고 관리자 계정을 생성하지 않는다", async () => {
    expect(await syncAdminEnvironment({})).toMatchObject({ ok: true, data: { status: "skipped" } });
    expect(await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: "", DEMO_ADMIN_PASSWORD: "" })).toMatchObject({ ok: true, data: { status: "skipped" } });
    expect(await prisma.adminUser.count()).toBe(0);
  });

  it("기존 한 계정의 아이디·비밀번호만 변경하고 같은 ID와 회원·동호회·감사 기록을 보존한다", async () => {
    const { admin } = await account("demoadmin");
    const member = await prisma.user.create({ data: { phone: "01087771234", name: "보존회원", nickname: "보존회원" } });
    const club = await prisma.club.create({ data: { name: "보존동호회", description: "유지", representativeName: "운영진", contactInfo: member.phone, primaryDays: "", regularMeeting: "", members: { create: { userId: member.id } } } });
    await prisma.adminAuditLog.create({ data: { adminId: admin.id, action: "PREVIOUS_RECORD", entityType: "AdminUser", entityId: admin.id } });
    await prisma.session.createMany({ data: [
      { adminId: admin.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 900_000) },
      { userId: member.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 900_000) },
    ] });
    const before = await prisma.club.findUniqueOrThrow({ where: { id: club.id }, include: { members: true } });
    const next = password();
    expect(await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: "admin", DEMO_ADMIN_PASSWORD: next })).toMatchObject({ ok: true, data: { status: "updated" } });
    expect(await prisma.adminUser.count()).toBe(1);
    expect((await prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } })).username).toBe("admin");
    expect((await loginAdmin({ username: "admin", password: next })).ok).toBe(true);
    expect(await prisma.club.findUnique({ where: { id: club.id }, include: { members: true } })).toEqual(before);
    expect(await prisma.session.count({ where: { userId: member.id } })).toBe(1);
    expect(await prisma.session.count({ where: { adminId: admin.id } })).toBe(0);
    expect(await prisma.adminAuditLog.count({ where: { action: "PREVIOUS_RECORD", adminId: admin.id } })).toBe(1);
    const log = await prisma.adminAuditLog.findFirstOrThrow({ where: { action: "ADMIN_ENVIRONMENT_SYNC" } });
    expect(JSON.stringify(log).includes(next)).toBe(false);
    const binding = await prisma.appSetting.findUniqueOrThrow({ where: { key: "admin-environment-account" } });
    expect(binding.value).toEqual({ adminId: admin.id });
  });

  it("동일한 값의 재기동은 해시·세션·잠금을 변경하지 않는다", async () => {
    const { admin, secret } = await account();
    const env = { DEMO_ADMIN_USERNAME: admin.username, DEMO_ADMIN_PASSWORD: secret };
    expect(await syncAdminEnvironment(env)).toMatchObject({ ok: true, data: { status: "unchanged" } });
    const locked = await prisma.adminUser.update({ where: { id: admin.id }, data: { failedAttempts: 3, lockedUntil: new Date(Date.now() + 900_000) } });
    await prisma.session.create({ data: { adminId: admin.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 900_000) } });
    expect(await syncAdminEnvironment(env)).toMatchObject({ ok: true, data: { status: "unchanged" } });
    expect(await prisma.adminUser.findUnique({ where: { id: admin.id } })).toEqual(locked);
    expect(await prisma.session.count()).toBe(1);
    expect(await prisma.adminAuditLog.count({ where: { action: "ADMIN_ENVIRONMENT_SYNC" } })).toBe(0);
  });

  it("연결 후 여러 관리자가 있어도 같은 ID의 계정을 계속 갱신한다", async () => {
    const { admin, secret } = await account();
    await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: admin.username, DEMO_ADMIN_PASSWORD: secret });
    const { admin: other } = await account("other_admin");
    const next = password();
    expect((await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: "renamed_admin", DEMO_ADMIN_PASSWORD: next })).ok).toBe(true);
    expect(await prisma.adminUser.findUnique({ where: { id: other.id } })).toEqual(other);
    expect((await prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } })).username).toBe("renamed_admin");
    expect(await prisma.adminUser.count()).toBe(2);
  });

  it("대상이 여러 명이고 아이디도 일치하지 않으면 추측하거나 계정을 추가하지 않는다", async () => {
    await account("first_admin"); await account("second_admin");
    expect((await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: "unknown_admin", DEMO_ADMIN_PASSWORD: password() })).ok).toBe(false);
    expect(await prisma.adminUser.count()).toBe(2);
    expect(await prisma.appSetting.count()).toBe(0);
  });

  it("최초 연결에서 여러 계정 중 아이디가 일치하는 계정만 선택한다", async () => {
    const { admin } = await account("first_admin"); const { admin: other } = await account("second_admin");
    const next = password();
    expect((await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: admin.username, DEMO_ADMIN_PASSWORD: next })).ok).toBe(true);
    expect(await prisma.adminUser.findUnique({ where: { id: other.id } })).toEqual(other);
    expect((await loginAdmin({ username: admin.username, password: next })).ok).toBe(true);
  });

  it("이미 연결한 계정이 없어져도 다른 계정으로 연결을 바꾸지 않는다", async () => {
    const { admin, secret } = await account();
    await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: admin.username, DEMO_ADMIN_PASSWORD: secret });
    await prisma.adminUser.delete({ where: { id: admin.id } });
    await account("another_admin");
    expect((await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: "another_admin", DEMO_ADMIN_PASSWORD: password() })).ok).toBe(false);
    expect(await prisma.adminUser.count()).toBe(1);
  });

  it("비활성 계정을 켜거나 다른 관리자의 아이디를 덮어쓰지 않는다", async () => {
    const { admin, secret } = await account();
    await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: admin.username, DEMO_ADMIN_PASSWORD: secret });
    await account("other_admin");
    expect((await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: "other_admin", DEMO_ADMIN_PASSWORD: password() })).ok).toBe(false);
    const inactive = await prisma.adminUser.update({ where: { id: admin.id }, data: { isActive: false } });
    expect((await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: admin.username, DEMO_ADMIN_PASSWORD: password() })).ok).toBe(false);
    expect(await prisma.adminUser.findUnique({ where: { id: admin.id } })).toEqual(inactive);
  });

  it("설정 누락·형식 오류·약한 값·bcrypt 바이트 상한 초과에는 아무것도 갱신하지 않는다", async () => {
    const { admin } = await account();
    for (const env of [
      { DEMO_ADMIN_USERNAME: "admin" },
      { DEMO_ADMIN_PASSWORD: password() },
      { DEMO_ADMIN_USERNAME: "Bad Name", DEMO_ADMIN_PASSWORD: password() },
      { DEMO_ADMIN_USERNAME: "admin", DEMO_ADMIN_PASSWORD: "short" },
      { DEMO_ADMIN_USERNAME: "admin", DEMO_ADMIN_PASSWORD: "A9" + "가".repeat(24) },
    ]) expect((await syncAdminEnvironment(env)).ok).toBe(false);
    expect(await prisma.adminUser.findUnique({ where: { id: admin.id } })).toEqual(admin);
    expect(await prisma.appSetting.count()).toBe(0);
  });

  it("관리자가 없으면 새 계정을 생성하지 않는다", async () => {
    expect((await syncAdminEnvironment({ DEMO_ADMIN_USERNAME: "admin", DEMO_ADMIN_PASSWORD: password() })).ok).toBe(false);
    expect(await prisma.adminUser.count()).toBe(0);
  });

  it("동시 기동은 계정 갱신과 감사 기록을 한 번만 남긴다", async () => {
    await account();
    const env = { DEMO_ADMIN_USERNAME: "admin", DEMO_ADMIN_PASSWORD: password() };
    const results = await Promise.all([syncAdminEnvironment(env), syncAdminEnvironment(env), syncAdminEnvironment(env)]);
    expect(results.every(result => result.ok)).toBe(true);
    expect(results.filter(result => result.ok && result.data.status === "updated")).toHaveLength(1);
    expect(await prisma.adminUser.count()).toBe(1);
    expect(await prisma.adminAuditLog.count({ where: { action: "ADMIN_ENVIRONMENT_SYNC" } })).toBe(1);
  });
});
