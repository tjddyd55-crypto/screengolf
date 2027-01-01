import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { randomToken, sha256 } from "@/lib/crypto";
import { ADMIN_COOKIE, MEMBER_COOKIE } from "@/server/auth/cookie-names";

const cookieState = vi.hoisted(() => ({ values: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieState.values.get(name);
      return value ? { name, value } : undefined;
    },
    set: () => undefined,
    delete: (name: string) => cookieState.values.delete(name),
  }),
  headers: async () => new Headers(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: () => undefined,
}));

const TABLES = [
  "BenefitClaim",
  "InventoryAudit",
  "InventoryMovement",
  "BenefitType",
  "InventoryItem",
  "CheckIn",
  "TournamentResult",
  "TournamentParticipant",
  "Tournament",
  "Announcement",
  "ClubEvent",
  "ClubJoinRequest",
  "ClubInvitation",
  "ClubMember",
  "Club",
  "ConsentRecord",
  "PhoneVerification",
  "VerificationGuard",
  "Session",
  "AdminAuditLog",
  "AdminUser",
  "QrCode",
  "ImageAsset",
];

async function sessionFor(input: { userId?: string; adminId?: string }): Promise<string> {
  const token = randomToken();
  await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId: input.userId,
      adminId: input.adminId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      ip: "127.0.0.1",
      userAgent: "vitest",
    },
  });
  return token;
}

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe("관리자 아닌 요청은 관리 동작을 거절한다", () => {
  beforeEach(async () => {
    cookieState.values.clear();
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.map((table) => `"${table}"`).join(", ")} RESTART IDENTITY CASCADE`);
  });

  it("회원 세션과 빈 세션은 승인, 상태, 설정, 공지, 재고, QR을 바꾸지 못한다", async () => {
    const { adminClubStatus, adminDecideClub, adminUserStatus, createTournamentAction, issueQrAction, saveAnnouncementAction, saveSettingsAction, stockAction } = await import("@/app/actions/admin");
    const member = await prisma.user.create({ data: { phone: "01070000991", name: "회원", nickname: "회원", status: "ACTIVE" } });
    const admin = await prisma.adminUser.create({ data: { username: "guardadmin", passwordHash: "x", name: "관리자" } });
    const club = await prisma.club.create({
      data: { name: "지키기회", description: "", representativeName: "회원", contactInfo: "01070000991", primaryDays: "", regularMeeting: "", status: "PENDING" },
    });
    const memberToken = await sessionFor({ userId: member.id });
    cookieState.values.set(MEMBER_COOKIE, memberToken);

    const refused = await Promise.all([
      adminDecideClub(null, form({ confirm: "yes", decision: "ACTIVE", clubId: club.id, memo: "몰래" })),
      adminClubStatus(null, form({ clubId: club.id, status: "ACTIVE" })),
      adminUserStatus(null, form({ userId: member.id, status: "SUSPENDED" })),
      saveSettingsAction(null, form({ storeName: "바뀐매장", logoText: "x", benefitCopy: "x", minClubMembers: "1", operatingMode: "staging", pass10Price: "1", nightFlatPrice: "1", nightFlatHours: "1" })),
      saveAnnouncementAction(null, form({ title: "몰래공지", body: "내용입니다", scope: "GLOBAL", status: "PUBLISHED" })),
      stockAction(null, form({ itemId: "missing", delta: "1", type: "INBOUND", note: "" })),
      createTournamentAction(null, form({ name: "몰래대회", eventDate: "2026-11-01T10:00", participants: "회원" })),
      issueQrAction(null, form({ label: "몰래" })),
    ]);
    for (const result of refused) expect(result).toEqual({ error: "관리자 로그인이 필요합니다." });
    expect((await prisma.club.findUnique({ where: { id: club.id } }))?.status).toBe("PENDING");
    expect((await prisma.user.findUnique({ where: { id: member.id } }))?.status).toBe("ACTIVE");
    expect(await prisma.announcement.count()).toBe(0);
    expect(await prisma.tournament.count()).toBe(0);
    expect(await prisma.qrCode.count()).toBe(0);
    expect(await prisma.adminAuditLog.count({ where: { adminId: admin.id, action: "CLUB_APPLICATION" } })).toBe(0);

    cookieState.values.clear();
    const anonymous = await adminDecideClub(null, form({ confirm: "yes", decision: "REJECTED", clubId: club.id }));
    expect(anonymous).toEqual({ error: "관리자 로그인이 필요합니다." });
    expect((await prisma.club.findUnique({ where: { id: club.id } }))?.status).toBe("PENDING");

    const adminToken = await sessionFor({ adminId: admin.id });
    cookieState.values.set(ADMIN_COOKIE, adminToken);
    const allowed = await adminDecideClub(null, form({ confirm: "yes", decision: "HOLD", clubId: club.id, memo: "보류 메모" }));
    expect(allowed).toEqual({ ok: "신청을 보류했습니다." });
    expect((await prisma.club.findUnique({ where: { id: club.id } }))?.status).toBe("HOLD");
  });
});
