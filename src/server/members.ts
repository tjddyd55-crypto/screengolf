import "server-only";
import { prisma, isUniqueViolation } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { normalizeKrMobile, validateKrMobileDigits } from "@/lib/phone";
import { acceptInvitation, applyToClub, linkPendingClubLeader } from "@/server/clubs";
import { getSettings } from "@/server/settings";

export async function registerMember(input: {
  phone: string;
  name: string;
  nickname: string;
  clubId?: string;
  inviteToken?: string;
  inviteClubId?: string;
  agreeTerms: boolean;
  agreePrivacy: boolean;
  ip: string;
}): Promise<Result<{ userId: string; clubId?: string }>> {
  const phone = normalizeKrMobile(input.phone);
  const phoneError = validateKrMobileDigits(phone);
  if (phoneError) return fail("PHONE", phoneError);
  if (input.name.trim().length < 2) return fail("NAME", "이름을 두 글자 이상 입력해 주세요.");
  if (input.nickname.trim().length < 2) return fail("NICK", "닉네임을 두 글자 이상 입력해 주세요.");
  if (!input.agreeTerms || !input.agreePrivacy) return fail("CONSENT", "이용약관과 개인정보 처리방침에 동의해 주세요.");
  const settings = await getSettings();
  if (!settings.signupsEnabled) return fail("CLOSED", "지금은 신규 가입을 받지 않습니다.");

  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing?.deletionRequestedAt) {
    return fail("PHONE", "이 번호의 이전 계정은 정리 중입니다. 매장에 문의해 주세요.");
  }
  if (existing?.status === "WITHDRAWN") return fail("PHONE", "탈퇴한 번호입니다. 개인정보 삭제 후에만 다시 가입할 수 있습니다.");
  if (existing) return fail("PHONE", "이미 가입된 휴대폰 번호입니다. 로그인해 주세요.");

  const user = await prisma.user.create({
    data: { name: input.name.trim(), nickname: input.nickname.trim(), phone, status: "ACTIVE", phoneVerifiedAt: new Date() },
  }).catch((error: unknown) => {
    if (isUniqueViolation(error)) return null;
    throw error;
  });
  if (!user) return fail("PHONE", "이미 가입된 휴대폰 번호입니다. 로그인해 주세요.");
  await prisma.consentRecord.create({
    data: {
      userId: user.id,
      termsVersion: settings.termsVersion,
      privacyVersion: settings.privacyVersion,
      ip: input.ip,
    },
  });

  if (input.inviteToken) {
    const joined = await acceptInvitation({ userId: user.id, token: input.inviteToken, clubId: input.inviteClubId });
    if (!joined.ok) {
      await prisma.user.delete({ where: { id: user.id } });
      return joined;
    }
    await linkPendingClubLeader(user.id);
    return ok({ userId: user.id, clubId: joined.data.clubId });
  }

  if (!input.clubId) {
    await linkPendingClubLeader(user.id);
    const leader = await prisma.clubMember.findFirst({ where: { userId: user.id, role: "LEADER", status: "ACTIVE", club: { status: "ACTIVE" } }, select: { clubId: true } });
    return ok({ userId: user.id, ...(leader ? { clubId: leader.clubId } : {}) });
  }

  const applied = await applyToClub({ userId: user.id, clubId: input.clubId });
  if (!applied.ok) {
    await prisma.user.delete({ where: { id: user.id } });
    return applied;
  }
  await linkPendingClubLeader(user.id);
  return ok({ userId: user.id, clubId: input.clubId });
}

export async function updateMemberProfile(input: { userId: string; name: string; nickname: string }): Promise<Result<true>> {
  const name = input.name.trim();
  const nickname = input.nickname.trim();
  if (name.length < 2) return fail("NAME", "이름을 두 글자 이상 입력해 주세요.");
  if (nickname.length < 2) return fail("NICK", "닉네임을 두 글자 이상 입력해 주세요.");
  const user = await prisma.user.findUnique({ where: { id: input.userId } });
  if (!user || user.status !== "ACTIVE" || user.deletionRequestedAt) return fail("USER", "활성 회원만 정보를 수정할 수 있습니다.");
  await prisma.user.update({ where: { id: user.id }, data: { name, nickname } });
  return ok(true);
}

export async function withdrawSelf(userId: string): Promise<Result<true>> {
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { status: "WITHDRAWN", withdrawnAt: new Date() } });
    await tx.clubMember.updateMany({ where: { userId }, data: { status: "WITHDRAWN" } });
    await tx.session.deleteMany({ where: { userId } });
  });
  return ok(true);
}

export async function anonymizeSelf(userId: string): Promise<Result<true>> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return fail("USER", "회원을 찾을 수 없습니다.");
  if (user.status !== "WITHDRAWN") return fail("STATUS", "탈퇴 후에 개인정보 삭제를 요청할 수 있습니다.");
  const token = `deleted-${user.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20)}`;
  await prisma.user.update({
    where: { id: user.id },
    data: {
      name: "탈퇴회원",
      nickname: "탈퇴회원",
      phone: token,
      deletionRequestedAt: new Date(),
    },
  });
  await prisma.session.deleteMany({ where: { userId } });
  return ok(true);
}

export async function setUserStatus(input: { adminId: string; userId: string; status: "ACTIVE" | "SUSPENDED" }): Promise<Result<true>> {
  const user = await prisma.user.findUnique({ where: { id: input.userId } });
  if (!user || user.deletionRequestedAt) return fail("USER", "회원을 찾을 수 없습니다.");
  await prisma.user.update({
    where: { id: user.id },
    data: { status: input.status, withdrawnAt: null },
  });
  return ok(true);
}
