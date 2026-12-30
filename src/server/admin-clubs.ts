import "server-only";
import type { Prisma, ClubMemberRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { normalizeKrMobile, validateKrMobileDigits } from "@/lib/phone";
import { sanitizeAuditText } from "@/lib/audit-view";
import { randomToken, sha256, seal } from "@/lib/crypto";
import { appUrl } from "@/lib/env";

type Profile = { name: string; representativeName: string; description?: string; contactInfo?: string };
const clean = (value: string) => value.normalize("NFKC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e]/g, " ").replace(/\s+/g, " ").trim();
function profile(input: Profile) {
  const name = clean(input.name), representativeName = clean(input.representativeName);
  if (name.length < 2 || name.length > 40) return fail("NAME", "동호회명은 2~40자로 입력해 주세요.");
  if (representativeName.length < 2 || representativeName.length > 30) return fail("NAME", "대표자 이름은 2~30자로 입력해 주세요.");
  const description = clean(input.description ?? "");
  if (description.length > 1000) return fail("DESCRIPTION", "동호회 소개는 1000자 이내로 입력해 주세요.");
  const contactInfo = input.contactInfo === undefined ? undefined : normalizeKrMobile(input.contactInfo);
  if (input.contactInfo !== undefined && (input.contactInfo.length > 30 || (input.contactInfo.trim() && !/^0\d{8,10}$/.test(contactInfo!)))) return fail("PHONE", "올바른 연락처를 입력해 주세요.");
  return ok({ name, representativeName, description, ...(contactInfo === undefined ? {} : { contactInfo }) });
}
async function withAdmin<T>(adminId: string, work: (tx: Prisma.TransactionClient) => Promise<Result<T>>): Promise<Result<T>> {
  return prisma.$transaction(async tx => {
    const admin = await tx.adminUser.findUnique({ where: { id: adminId }, select: { isActive: true } });
    if (!admin?.isActive) return fail("FORBIDDEN", "관리자만 동호회를 관리할 수 있습니다.");
    return work(tx);
  }, { timeout: 15_000 });
}
async function lockedClub(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${id} FOR UPDATE`;
  return tx.club.findUnique({ where: { id } });
}
async function audit(tx: Prisma.TransactionClient, adminId: string, club: { id: string; name: string }, action: string, extra: Record<string, string> = {}) {
  await tx.adminAuditLog.create({ data: { adminId, action, entityType: "Club", entityId: club.id, metadata: { clubName: sanitizeAuditText(club.name), ...extra } } });
}

export async function adminCreateClub(input: Profile & { adminId: string }): Promise<Result<{ clubId: string }>> {
  return withAdmin(input.adminId, async tx => {
    const parsed = profile(input);
    if (!parsed.ok) return parsed;
    const key = `admin-club-name:${parsed.data.name.toLocaleLowerCase("ko-KR")}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`;
    const duplicate = await tx.club.findFirst({ where: { name: { equals: parsed.data.name, mode: "insensitive" }, status: { not: "REJECTED" } }, select: { id: true } });
    if (duplicate) return fail("DUPLICATE", "같은 이름의 동호회가 있습니다. 기존 동호회를 확인해 주세요.");
    const club = await tx.club.create({ data: { ...parsed.data, contactInfo: parsed.data.contactInfo ?? "", primaryDays: "", regularMeeting: "", status: "ACTIVE", approvedAt: new Date() } });
    await audit(tx, input.adminId, club, "CLUB_ADMIN_CREATE");
    return ok({ clubId: club.id });
  });
}
export async function adminUpdateClub(input: Profile & { adminId: string; clubId: string }): Promise<Result<true>> {
  return withAdmin(input.adminId, async tx => {
    const parsed = profile(input);
    if (!parsed.ok) return parsed;
    const club = await lockedClub(tx, input.clubId);
    if (!club) return fail("CLUB", "동호회를 찾을 수 없습니다.");
    await tx.club.update({ where: { id: club.id }, data: parsed.data });
    // Editing a contact never changes the original application ownership number.
    await audit(tx, input.adminId, { id: club.id, name: parsed.data.name }, "CLUB_ADMIN_UPDATE");
    return ok(true);
  });
}
export async function adminDeactivateClub(input: { adminId: string; clubId: string }): Promise<Result<true>> {
  return withAdmin(input.adminId, async tx => {
    const club = await lockedClub(tx, input.clubId);
    if (!club) return fail("CLUB", "동호회를 찾을 수 없습니다.");
    await tx.club.update({ where: { id: club.id }, data: { status: "SUSPENDED" } });
    await tx.clubInvitation.updateMany({ where: { clubId: club.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, input.adminId, club, "CLUB_ADMIN_DEACTIVATE");
    return ok(true);
  });
}
export async function adminAddClubMember(input: { adminId: string; clubId: string; userId: string }): Promise<Result<true>> {
  return withAdmin(input.adminId, async tx => {
    const club = await lockedClub(tx, input.clubId);
    if (!club || club.status !== "ACTIVE") return fail("CLUB", "운영 중인 동호회에만 회원을 추가할 수 있습니다.");
    const user = await tx.user.findUnique({ where: { id: input.userId } });
    if (!user || user.status !== "ACTIVE" || user.deletionRequestedAt || validateKrMobileDigits(user.phone)) return fail("USER", "가입·휴대폰 인증을 마친 활성 회원을 선택해 주세요.");
    const existing = await tx.clubMember.findUnique({ where: { clubId_userId: { clubId: club.id, userId: user.id } } });
    if (existing?.status === "ACTIVE") return fail("MEMBER", "이미 이 동호회의 회원입니다.");
    await tx.clubMember.upsert({ where: { clubId_userId: { clubId: club.id, userId: user.id } },
      create: { clubId: club.id, userId: user.id, role: "MEMBER", source: "ADMIN", status: "ACTIVE" },
      update: { role: "MEMBER", source: "ADMIN", status: "ACTIVE", joinedAt: new Date() },
    });
    await tx.clubJoinRequest.updateMany({ where: { clubId: club.id, userId: user.id, status: "PENDING" }, data: { status: "APPROVED", decidedAt: new Date() } });
    await audit(tx, input.adminId, club, "CLUB_ADMIN_MEMBER_ADD");
    return ok(true);
  });
}
export async function adminSetClubRole(input: { adminId: string; clubId: string; userId: string; role: ClubMemberRole }): Promise<Result<true>> {
  return withAdmin(input.adminId, async tx => {
    if (!["LEADER", "STAFF", "MEMBER"].includes(input.role)) return fail("ROLE", "역할을 선택해 주세요.");
    const club = await lockedClub(tx, input.clubId);
    if (!club || !["ACTIVE", "SUSPENDED"].includes(club.status)) return fail("CLUB", "승인된 동호회의 회원만 관리할 수 있습니다.");
    const member = await tx.clubMember.findUnique({ where: { clubId_userId: { clubId: club.id, userId: input.userId } }, include: { user: true } });
    if (!member || member.status !== "ACTIVE" || member.user.status !== "ACTIVE" || member.user.deletionRequestedAt) return fail("MEMBER", "동호회의 활성 회원을 선택해 주세요.");
    if (input.role === "LEADER") await tx.clubMember.updateMany({ where: { clubId: club.id, role: "LEADER", userId: { not: input.userId } }, data: { role: "MEMBER" } });
    await tx.clubMember.update({ where: { id: member.id }, data: { role: input.role } });
    await audit(tx, input.adminId, club, "CLUB_ADMIN_MEMBER_ROLE", { role: input.role });
    return ok(true);
  });
}
export async function adminIssueClubInvitation(input: { adminId: string; clubId: string; days: number }): Promise<Result<{ url: string }>> {
  return withAdmin(input.adminId, async tx => {
    const club = await lockedClub(tx, input.clubId);
    if (!club || club.status !== "ACTIVE") return fail("CLUB", "운영 중인 동호회만 초대 링크를 만들 수 있습니다.");
    if (!Number.isInteger(input.days) || input.days < 1 || input.days > 365) return fail("DAYS", "초대 유효 기간은 1~365일로 입력해 주세요.");
    const base = appUrl();
    if (!base) return fail("APP_URL", "가입 주소 설정을 확인해 주세요.");
    const token = randomToken();
    await tx.clubInvitation.create({ data: { clubId: club.id, tokenHash: sha256(token), tokenSeal: seal(token), expiresAt: new Date(Date.now() + input.days * 86_400_000), createdById: `admin:${input.adminId}` } });
    await audit(tx, input.adminId, club, "CLUB_ADMIN_INVITE");
    return ok({ url: `${base}/invite/${token}?clubId=${club.id}` });
  });
}
export async function adminRevokeClubInvitation(input: { adminId: string; clubId: string; invitationId: string }): Promise<Result<true>> {
  return withAdmin(input.adminId, async tx => {
    const club = await lockedClub(tx, input.clubId);
    if (!club) return fail("CLUB", "동호회를 찾을 수 없습니다.");
    const changed = await tx.clubInvitation.updateMany({ where: { id: input.invitationId, clubId: club.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!changed.count) return fail("INVITE", "사용 중인 초대 링크를 찾을 수 없습니다.");
    await audit(tx, input.adminId, club, "CLUB_ADMIN_INVITE_REVOKE");
    return ok(true);
  });
}
