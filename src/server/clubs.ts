import "server-only";
import { createHmac } from "node:crypto";
import type { ClubMemberRole, ClubStatus, JoinSource, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { randomToken, seal, sha256, unseal } from "@/lib/crypto";
import { appUrl, requireAuthSecret } from "@/lib/env";
import { normalizeKrMobile, validateKrMobileDigits } from "@/lib/phone";
import { writeAudit } from "@/server/audit";
import { sanitizeAuditText } from "@/lib/audit-view";
import { getSettings } from "@/server/settings";

export const ROLE_LABEL: Record<ClubMemberRole, string> = {
  LEADER: "동호회장",
  STAFF: "운영진",
  MEMBER: "회원",
};

export const CLUB_STATUS_LABEL: Record<ClubStatus, string> = {
  PENDING: "접수 대기",
  ACTIVE: "운영 중",
  SUSPENDED: "운영 정지",
  REJECTED: "거절",
  HOLD: "보류",
};

export async function countActiveMembers(clubId: string): Promise<number> {
  return prisma.clubMember.count({ where: { clubId, status: "ACTIVE", user: { status: "ACTIVE" } } });
}

export async function benefitGate(clubId: string): Promise<{ eligible: boolean; activeCount: number; min: number; reason: string }> {
  const settings = await getSettings();
  const club = await prisma.club.findUnique({ where: { id: clubId } });
  const activeCount = club ? await countActiveMembers(clubId) : 0;
  if (!club || club.status !== "ACTIVE") {
    return { eligible: false, activeCount, min: settings.minClubMembers, reason: "관리자 승인이 끝난 동호회만 혜택을 사용할 수 있습니다." };
  }
  if (activeCount < settings.minClubMembers) {
    return {
      eligible: false,
      activeCount,
      min: settings.minClubMembers,
      reason: `정식 혜택은 활성 회원 ${settings.minClubMembers}명 이상일 때 시작됩니다. 현재 ${activeCount}명입니다.`,
    };
  }
  return { eligible: true, activeCount, min: settings.minClubMembers, reason: "혜택 사용 가능" };
}

export async function userHasQualifyingClub(userId: string): Promise<boolean> {
  const memberships = await prisma.clubMember.findMany({
    where: { userId, status: "ACTIVE", club: { status: "ACTIVE" } },
    select: { clubId: true },
  });
  for (const membership of memberships) {
    const gate = await benefitGate(membership.clubId);
    if (gate.eligible) return true;
  }
  return false;
}

function cleanApplicationText(value: string): string {
  return value.normalize("NFKC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/g, " ").replace(/\s+/g, " ").trim();
}

export async function createClubApplication(input: {
  name: string;
  representativeName: string;
  contactInfo: string;
  description: string;
  primaryDays: string;
  regularMeeting: string;
  ip: string;
  website?: string;
}): Promise<Result<{ clubId?: string }>> {
  const name = cleanApplicationText(input.name);
  const representativeName = cleanApplicationText(input.representativeName);
  const contactInfo = normalizeKrMobile(input.contactInfo);
  if (name.length < 2 || name.length > 40) return fail("NAME", "동호회 이름은 2자 이상 40자 이내로 입력해 주세요.");
  if (representativeName.length < 2 || representativeName.length > 30) return fail("NAME", "운영진 이름은 2자 이상 30자 이내로 입력해 주세요.");
  if (input.contactInfo.length > 30 || validateKrMobileDigits(contactInfo)) return fail("PHONE", "연락처는 휴대폰 번호로 입력해 주세요.");
  const description = cleanApplicationText(input.description).slice(0, 300);
  const primaryDays = cleanApplicationText(input.primaryDays).slice(0, 40);
  const regularMeeting = cleanApplicationText(input.regularMeeting).slice(0, 40);
  const hash = (value: string) => createHmac("sha256", requireAuthSecret()).update(`club-application:${value}`).digest("hex");
  const ipHash = hash(`ip:${input.ip || "unknown"}`);
  const phoneHash = hash(`phone:${contactInfo}`);
  return prisma.$transaction(async (tx) => {
    // Serialize both limits and duplicate checks across processes, not just this worker.
    for (const key of [ipHash, phoneHash].sort()) {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`;
    }
    const now = Date.now();
    for (const where of [{ ipHash }, { phoneHash }]) {
      const hourly = await tx.clubApplicationAttempt.count({ where: { ...where, createdAt: { gte: new Date(now - 3_600_000) } } });
      const daily = await tx.clubApplicationAttempt.count({ where: { ...where, createdAt: { gte: new Date(now - 86_400_000) } } });
      if (hourly >= 3 || daily >= 10) return fail("RATE", "신청이 너무 많습니다. 나중에 다시 시도해 주세요.");
    }
    await tx.clubApplicationAttempt.create({ data: { ipHash, phoneHash } });
    // Bots and repeated pending applications get the same public acknowledgement.
    // Do not reveal whether a member, club, or matching application already exists.
    if (input.website) return ok({});
    const duplicate = await tx.club.findFirst({
      where: { applicationPhone: contactInfo, name: { equals: name, mode: "insensitive" }, status: { in: ["PENDING", "HOLD"] } },
      select: { id: true },
    });
    if (duplicate) return ok({});
    const club = await tx.club.create({
      data: { name, description, representativeName, contactInfo, applicationPhone: contactInfo, primaryDays, regularMeeting, status: "PENDING" },
    });
    return ok({ clubId: club.id });
  }, { timeout: 15_000 });
}

async function claimApprovedApplication(tx: Prisma.TransactionClient, clubId: string, userId: string) {
  // The club row also serializes approval/hold decisions against a claim.
  await tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${clubId} FOR UPDATE`;
  const club = await tx.club.findUnique({ where: { id: clubId }, include: { applicationClaim: true } });
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (!club || club.status !== "ACTIVE" || !club.approvedAt || club.applicationClaim) return;
  if (!user || user.status !== "ACTIVE" || user.deletionRequestedAt || club.applicationPhone !== normalizeKrMobile(user.phone)) return;
  if (!user.phoneVerifiedAt) return;
  // Never take ownership from a previous leader, including a suspended/withdrawn one.
  if (await tx.clubMember.findFirst({ where: { clubId, role: "LEADER" } })) return;
  await tx.clubApplicationClaim.create({ data: { clubId, userId } });
  await tx.clubMember.upsert({
    where: { clubId_userId: { clubId, userId } },
    create: { clubId, userId, role: "LEADER", status: "ACTIVE", source: "APPLICATION" },
    update: { role: "LEADER", status: "ACTIVE", source: "APPLICATION" },
  });
}

// Called only after verified signup/login, or approval of an existing verified account.
export async function linkPendingClubLeader(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status !== "ACTIVE" || user.deletionRequestedAt || !user.phoneVerifiedAt) return;
  const clubs = await prisma.club.findMany({
    where: { applicationPhone: normalizeKrMobile(user.phone), status: "ACTIVE", approvedAt: { not: null }, applicationClaim: null },
    select: { id: true }, orderBy: { id: "asc" },
  });
  for (const club of clubs) {
    await prisma.$transaction((tx) => claimApprovedApplication(tx, club.id, user.id));
  }
}

export async function canViewClubDetails(userId: string | null, clubId: string): Promise<boolean> {
  const club = await prisma.club.findUnique({ where: { id: clubId }, select: { status: true } });
  if (!club) return false;
  if (club.status === "ACTIVE" || club.status === "SUSPENDED") return true;
  if (!userId) return false;
  const member = await prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId } } });
  return Boolean(member && member.status === "ACTIVE");
}

export async function decideClubApplication(input: {
  adminId: string;
  clubId: string;
  decision: "ACTIVE" | "HOLD" | "REJECTED";
  memo?: string;
}): Promise<Result<true>> {
  const admin = await prisma.adminUser.findUnique({ where: { id: input.adminId } });
  if (!admin?.isActive) return fail("FORBIDDEN", "관리자만 신청을 처리할 수 있습니다.");
  const club = await prisma.club.findUnique({ where: { id: input.clubId } });
  if (!club) return fail("CLUB", "동호회를 찾을 수 없습니다.");
  const memo = (input.memo ?? "").trim().slice(0, 500);
  await prisma.club.update({
    where: { id: club.id },
    data: {
      status: input.decision,
      adminMemo: memo,
      approvedAt: input.decision === "ACTIVE" ? new Date() : club.approvedAt,
    },
  });
  await writeAudit({
    adminId: admin.id,
    action: "CLUB_APPLICATION",
    entityType: "Club",
    entityId: club.id,
    metadata: { status: { from: club.status, to: input.decision }, clubName: sanitizeAuditText(club.name) },
  });
  if (input.decision === "ACTIVE" && club.applicationPhone) {
    const user = await prisma.user.findUnique({ where: { phone: club.applicationPhone }, select: { id: true } });
    if (user) await linkPendingClubLeader(user.id);
  }
  return ok(true);
}

export async function applyToClub(input: { userId: string; clubId: string; message?: string }): Promise<Result<{ requestId: string }>> {
  const club = await prisma.club.findUnique({ where: { id: input.clubId } });
  if (!club || club.status !== "ACTIVE") return fail("CLUB", "운영 중인 동호회만 가입을 신청할 수 있습니다.");
  const existing = await prisma.clubMember.findUnique({
    where: { clubId_userId: { clubId: input.clubId, userId: input.userId } },
  });
  if (existing && existing.status === "ACTIVE") return fail("MEMBER", "이미 이 동호회 회원입니다.");
  const pending = await prisma.clubJoinRequest.findFirst({
    where: { clubId: input.clubId, userId: input.userId, status: "PENDING" },
  });
  if (pending) return fail("PENDING", "이미 승인 대기 중인 신청이 있습니다.");
  const request = await prisma.clubJoinRequest.create({
    data: { clubId: input.clubId, userId: input.userId, message: input.message?.trim() || null },
  });
  return ok({ requestId: request.id });
}

export async function decideJoinRequest(input: {
  actorUserId: string;
  requestId: string;
  approve: boolean;
}): Promise<Result<{ clubId: string }>> {
  const request = await prisma.clubJoinRequest.findUnique({ where: { id: input.requestId } });
  if (!request || request.status !== "PENDING") return fail("REQUEST", "처리할 가입 신청이 없습니다.");
  const actor = await assertClubRole(input.actorUserId, request.clubId, ["LEADER"]);
  if (!actor) return fail("FORBIDDEN", "본인 동호회의 회장만 가입을 승인할 수 있습니다.");
  await prisma.$transaction(async (tx) => {
    await tx.clubJoinRequest.update({
      where: { id: request.id },
      data: { status: input.approve ? "APPROVED" : "REJECTED", decidedAt: new Date(), decidedByUserId: input.actorUserId },
    });
    if (!input.approve) return;
    await tx.clubMember.upsert({
      where: { clubId_userId: { clubId: request.clubId, userId: request.userId } },
      create: { clubId: request.clubId, userId: request.userId, role: "MEMBER", status: "ACTIVE", source: "APPLICATION" },
      update: { status: "ACTIVE", role: "MEMBER", joinedAt: new Date() },
    });
  });
  return ok({ clubId: request.clubId });
}

export async function assertClubRole(userId: string, clubId: string, roles: ClubMemberRole[]) {
  const member = await prisma.clubMember.findUnique({
    where: { clubId_userId: { clubId, userId } },
    include: { club: { select: { status: true } } },
  });
  if (!member || member.status !== "ACTIVE" || !roles.includes(member.role)) return null;
  if (member.club.status !== "ACTIVE" && member.club.status !== "SUSPENDED") return null;
  return member;
}

export async function updateClubProfile(input: {
  actorUserId: string;
  clubId: string;
  name: string;
  description: string;
  contactInfo: string;
  primaryDays: string;
  regularMeeting: string;
}): Promise<Result<{ clubId: string }>> {
  const actor = await assertClubRole(input.actorUserId, input.clubId, ["LEADER"]);
  if (!actor) return fail("FORBIDDEN", "본인 동호회 정보만 수정할 수 있습니다.");
  await prisma.club.update({
    where: { id: input.clubId },
    data: {
      name: input.name.trim(),
      description: input.description.trim(),
      contactInfo: input.contactInfo.trim(),
      primaryDays: input.primaryDays.trim(),
      regularMeeting: input.regularMeeting.trim(),
    },
  });
  return ok({ clubId: input.clubId });
}

export async function setMemberRole(input: {
  actorUserId: string;
  clubId: string;
  memberId: string;
  role: ClubMemberRole;
}): Promise<Result<true>> {
  const actor = await assertClubRole(input.actorUserId, input.clubId, ["LEADER"]);
  if (!actor) return fail("FORBIDDEN", "회장만 역할을 바꿀 수 있습니다.");
  const target = await prisma.clubMember.findFirst({ where: { id: input.memberId, clubId: input.clubId } });
  if (!target || target.status !== "ACTIVE") return fail("MEMBER", "활성 회원을 찾을 수 없습니다.");
  if (target.role === "LEADER" && input.role !== "LEADER") {
    const leaders = await prisma.clubMember.count({ where: { clubId: input.clubId, role: "LEADER", status: "ACTIVE" } });
    if (leaders <= 1) return fail("LEADER", "마지막 동호회장의 역할은 바꿀 수 없습니다.");
  }
  await prisma.clubMember.update({ where: { id: target.id }, data: { role: input.role } });
  return ok(true);
}

export async function withdrawMember(input: { actorUserId: string; clubId: string; memberId: string }): Promise<Result<true>> {
  const actor = await assertClubRole(input.actorUserId, input.clubId, ["LEADER"]);
  if (!actor) return fail("FORBIDDEN", "회장만 회원을 탈퇴 처리할 수 있습니다.");
  const target = await prisma.clubMember.findFirst({ where: { id: input.memberId, clubId: input.clubId } });
  if (!target) return fail("MEMBER", "회원을 찾을 수 없습니다.");
  if (target.role === "LEADER" && target.status === "ACTIVE") {
    const leaders = await prisma.clubMember.count({ where: { clubId: input.clubId, role: "LEADER", status: "ACTIVE" } });
    if (leaders <= 1) return fail("LEADER", "마지막 동호회장은 탈퇴 처리할 수 없습니다.");
  }
  await prisma.clubMember.update({ where: { id: target.id }, data: { status: "WITHDRAWN" } });
  return ok(true);
}

export function hashToken(token: string): string {
  return sha256(token);
}

export async function issueInvitation(input: {
  actorUserId: string;
  clubId: string;
  expiresAt?: Date | null;
}): Promise<Result<{ url: string; invitationId: string }>> {
  const actor = await assertClubRole(input.actorUserId, input.clubId, ["LEADER"]);
  if (!actor) return fail("FORBIDDEN", "회장만 초대 링크를 발급할 수 있습니다.");
  const club = await prisma.club.findUnique({ where: { id: input.clubId }, select: { status: true } });
  if (!club || club.status !== "ACTIVE") return fail("CLUB", "승인된 동호회만 초대 링크를 만들 수 있습니다.");
  const base = appUrl();
  if (!base) return fail("APP_URL", "초대 링크를 만들 주소가 아직 없습니다.");
  const token = randomToken();
  const row = await prisma.clubInvitation.create({
    data: {
      clubId: input.clubId,
      tokenHash: sha256(token),
      tokenSeal: seal(token),
      expiresAt: input.expiresAt ?? null,
      createdById: input.actorUserId,
    },
  });
  return ok({ invitationId: row.id, url: `${base}/invite/${token}?clubId=${input.clubId}` });
}

export async function revokeInvitation(input: { actorUserId: string; invitationId: string }): Promise<Result<true>> {
  const invitation = await prisma.clubInvitation.findUnique({ where: { id: input.invitationId } });
  if (!invitation) return fail("INVITE", "초대 링크를 찾을 수 없습니다.");
  const actor = await assertClubRole(input.actorUserId, invitation.clubId, ["LEADER"]);
  if (!actor) return fail("FORBIDDEN", "본인 동호회 초대만 폐기할 수 있습니다.");
  await prisma.clubInvitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
  return ok(true);
}

export async function findInvitation(token: string, clubId?: string) {
  const row = await prisma.clubInvitation.findUnique({
    where: { tokenHash: sha256(token) },
    include: { club: true },
  });
  if (!row) return null;
  if (clubId && row.clubId !== clubId) return null;
  return row;
}

export function invitationState(row: { revokedAt: Date | null; expiresAt: Date | null }): "active" | "revoked" | "expired" {
  if (row.revokedAt) return "revoked";
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return "expired";
  return "active";
}

export async function acceptInvitation(input: { userId: string; token: string; clubId?: string }): Promise<Result<{ clubId: string }>> {
  const found = await findInvitation(input.token, input.clubId);
  if (!found) return fail("INVITE", "유효하지 않거나 만료된 초대 링크입니다.");
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${found.clubId} FOR UPDATE`;
    const row = await tx.clubInvitation.findUnique({ where: { id: found.id }, include: { club: true } });
    if (!row || row.club.status !== "ACTIVE" || invitationState(row) !== "active") return fail("INVITE", "유효하지 않거나 만료된 초대 링크입니다.");
    const user = await tx.user.findUnique({ where: { id: input.userId } });
    if (!user || user.status !== "ACTIVE" || user.deletionRequestedAt) return fail("USER", "활성 회원만 초대에 참여할 수 있습니다.");
    await tx.clubMember.upsert({
      where: { clubId_userId: { clubId: row.clubId, userId: input.userId } },
      create: { clubId: row.clubId, userId: input.userId, role: "MEMBER", status: "ACTIVE", source: "INVITE" satisfies JoinSource },
      update: { status: "ACTIVE", source: "INVITE" },
    });
    await tx.clubJoinRequest.updateMany({ where: { clubId: row.clubId, userId: input.userId, status: "PENDING" }, data: { status: "APPROVED", decidedAt: new Date() } });
    return ok({ clubId: row.clubId });
  });
}

export async function listPublicMembers(clubId: string) {
  const rows = await prisma.clubMember.findMany({
    where: { clubId, status: "ACTIVE" },
    orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
    select: {
      id: true,
      userId: true,
      role: true,
      joinedAt: true,
      user: { select: { nickname: true, status: true } },
    },
  });
  const visits =
    rows.length === 0
      ? []
      : await prisma.checkIn.groupBy({
          by: ["userId"],
          where: { clubId, userId: { in: rows.map((row) => row.userId) } },
          _max: { checkedInAt: true },
        });
  const lastVisit = new Map(visits.map((row) => [row.userId, row._max.checkedInAt]));
  return rows.map((row) => ({
    id: row.id,
    nickname: row.user.nickname,
    role: row.role,
    roleLabel: ROLE_LABEL[row.role],
    userStatus: row.user.status,
    joinedAt: row.joinedAt,
    lastVisitAt: lastVisit.get(row.userId) ?? null,
  }));
}

export function openInvitationToken(tokenSeal: string): string | null {
  return unseal(tokenSeal);
}

export async function setClubStatus(input: { adminId: string; clubId: string; status: ClubStatus }): Promise<Result<true>> {
  const club = await prisma.club.findUnique({ where: { id: input.clubId } });
  if (!club) return fail("CLUB", "동호회를 찾을 수 없습니다.");
  if (input.status === "ACTIVE" && club.status !== "ACTIVE") {
    const settings = await getSettings();
    const activeCount = await countActiveMembers(club.id);
    const alreadyApproved = club.approvedAt != null || club.status === "SUSPENDED";
    if (activeCount < settings.minClubMembers && !alreadyApproved) {
      return fail(
        "MIN_MEMBERS",
        `활성화에는 최소 ${settings.minClubMembers}명의 인증 회원이 필요합니다(현재 ${activeCount}명)`,
      );
    }
  }
  await prisma.club.update({
    where: { id: club.id },
    data: { status: input.status, approvedAt: input.status === "ACTIVE" ? new Date() : club.approvedAt },
  });
  return ok(true);
}
