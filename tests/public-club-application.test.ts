import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createClubApplication, decideClubApplication, linkPendingClubLeader, issueInvitation, benefitGate } from "@/server/clubs";
import { registerMember } from "@/server/members";
import { ensureDefaultSettings } from "@/server/settings";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ "x-forwarded-for": "127.0.0.8" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const phone = "01081234567";
const application = (extra: Partial<Parameters<typeof createClubApplication>[0]> = {}) => createClubApplication({
  name: "공개모임", representativeName: "운영진", contactInfo: "010-8123-4567", description: "", primaryDays: "", regularMeeting: "", ip: "127.0.0.1", ...extra,
});
async function apply(extra: Partial<Parameters<typeof createClubApplication>[0]> = {}) {
  const result = await application(extra);
  expect(result.ok).toBe(true);
  if (!result.ok || !result.data.clubId) throw new Error("신청이 생성되지 않았습니다");
  return result.data.clubId;
}
async function account(number = phone) {
  return prisma.user.create({ data: { phone: number, name: "인증회원", nickname: "인증회원", phoneVerifiedAt: new Date() } });
}
async function admin() {
  return prisma.adminUser.create({ data: { username: "public-admin", passwordHash: "unused", name: "관리자" } });
}
async function approve(clubId: string) {
  const actor = await admin();
  expect((await decideClubApplication({ adminId: actor.id, clubId, decision: "ACTIVE" })).ok).toBe(true);
}
const signup = (number = phone) => registerMember({ phone: number, name: "가입회원", nickname: "운영회원", agreeTerms: true, agreePrivacy: true, ip: "127.0.0.1" });

beforeEach(async () => {
  // Dedicated local test database only; cascade clears dependent fixtures.
  await prisma.$executeRawUnsafe('TRUNCATE "Club", "User", "AdminUser", "ClubApplicationAttempt", "AppSetting" CASCADE');
  await ensureDefaultSettings();
});

describe("공개 신청과 인증 번호 기반 승인 연결", () => {
  it("로그인 없이 신청을 저장하고 입력을 정리하되 회원·운영 권한은 만들지 않는다", async () => {
    const id = await apply({ name: "  공개\u200b모임  ", representativeName: " 운영진\n이름 ", description: "  소개\t 내용 " });
    const club = await prisma.club.findUniqueOrThrow({ where: { id } });
    expect(club.name).toBe("공개 모임");
    expect(club.representativeName).toBe("운영진 이름");
    expect(club.description).toBe("소개 내용");
    expect(club.contactInfo).toBe(phone);
    expect(club.applicationPhone).toBe(phone);
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.clubMember.count()).toBe(0);
    const attempts = await prisma.clubApplicationAttempt.findMany();
    expect(JSON.stringify(attempts)).not.toContain(phone);
    expect(JSON.stringify(attempts)).not.toContain("127.0.0.1");
  });

  it("서버 액션도 회원 쿠키 없이 같은 접수 완료 화면으로 보낸다", async () => {
    const { submitClubApplication } = await import("@/app/actions/member");
    const data = new FormData();
    for (const [key, value] of Object.entries({ name: "비회원신청", representativeName: "신청자", contactPhone: phone })) data.set(key, value);
    await expect(submitClubApplication(null, data)).rejects.toThrow("NEXT_REDIRECT");
    expect(await prisma.club.count({ where: { name: "비회원신청" } })).toBe(1);
  });

  it("승인+정규화 번호 일치로 가입한 계정만 회장이 되고 초대 링크를 발급한다", async () => {
    const id = await apply();
    await approve(id);
    const result = await signup("010-8123-4567");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.clubId).toBe(id);
    expect(await prisma.clubApplicationClaim.findUnique({ where: { clubId: id } })).toMatchObject({ userId: result.data.userId });
    expect((await issueInvitation({ actorUserId: result.data.userId, clubId: id })).ok).toBe(true);
    expect((await benefitGate(id)).eligible).toBe(false);
  });

  it.each(["PENDING", "HOLD", "REJECTED"] as const)("%s 신청은 번호가 같아도 연결하거나 운영 권한을 주지 않는다", async (status) => {
    const id = await apply();
    if (status !== "PENDING") {
      const actor = await admin();
      await decideClubApplication({ adminId: actor.id, clubId: id, decision: status });
    }
    const result = await signup();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    await linkPendingClubLeader(result.data.userId);
    expect(await prisma.clubApplicationClaim.count()).toBe(0);
    expect(await prisma.clubMember.count()).toBe(0);
    expect((await issueInvitation({ actorUserId: result.data.userId, clubId: id })).ok).toBe(false);
  });

  it("다른 번호로 가입한 계정에는 연결하지 않는다", async () => {
    const id = await apply();
    await approve(id);
    const result = await signup("01089999999");
    expect(result.ok).toBe(true);
    expect(await prisma.clubMember.count()).toBe(0);
    expect(await prisma.clubApplicationClaim.count()).toBe(0);
  });

  it("먼저 가입한 인증 회원은 승인 때 연결한다", async () => {
    const member = await account();
    const id = await apply();
    expect(await prisma.clubMember.count()).toBe(0);
    await approve(id);
    expect(await prisma.clubApplicationClaim.findUnique({ where: { clubId: id } })).toMatchObject({ userId: member.id });
  });

  it("이미 연결된 신청은 회원 탈퇴·번호 변경 뒤에도 다른 계정에 재연결하지 않는다", async () => {
    const id = await apply();
    await approve(id);
    const owner = await account();
    await linkPendingClubLeader(owner.id);
    await prisma.clubMember.deleteMany({ where: { clubId: id } });
    await prisma.user.update({ where: { id: owner.id }, data: { phone: "deleted-account", status: "WITHDRAWN" } });
    const replacement = await account();
    await linkPendingClubLeader(replacement.id);
    expect(await prisma.clubMember.count()).toBe(0);
    expect(await prisma.clubApplicationClaim.findUnique({ where: { clubId: id } })).toMatchObject({ userId: owner.id });
  });

  it("동시 가입은 하나만 성공하고 동시 연결도 회원·신청당 한 번만 반영한다", async () => {
    const id = await apply();
    await approve(id);
    const results = await Promise.all([signup(), signup(), signup()]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const member = await prisma.user.findUniqueOrThrow({ where: { phone } });
    await Promise.all(Array.from({ length: 8 }, () => linkPendingClubLeader(member.id)));
    expect(await prisma.clubMember.count({ where: { clubId: id, role: "LEADER" } })).toBe(1);
    expect(await prisma.clubApplicationClaim.count({ where: { clubId: id } })).toBe(1);
    // The database itself rejects a second claim, independent of application locks.
    await expect(prisma.clubApplicationClaim.create({ data: { clubId: id, userId: "another" } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("초대 검증에 실패한 가입은 회장 연결을 소비하지 않는다", async () => {
    const id = await apply();
    await approve(id);
    const failed = await registerMember({ phone, name: "가입회원", nickname: "운영회원", agreeTerms: true, agreePrivacy: true, ip: "127.0.0.1", inviteToken: "invalid-invitation" });
    expect(failed.ok).toBe(false);
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.clubApplicationClaim.count()).toBe(0);
    expect((await signup()).ok).toBe(true);
    expect(await prisma.clubApplicationClaim.count()).toBe(1);
  });

  it("이전 회장이 있거나 계정이 정지·삭제 대기이면 연결하지 않는다", async () => {
    const id = await apply();
    const previous = await account("01089999999");
    await prisma.clubMember.create({ data: { clubId: id, userId: previous.id, role: "LEADER", status: "WITHDRAWN" } });
    await approve(id);
    const candidate = await account();
    await linkPendingClubLeader(candidate.id);
    expect(await prisma.clubApplicationClaim.count()).toBe(0);
    await prisma.clubMember.deleteMany();
    await prisma.user.update({ where: { id: candidate.id }, data: { status: "SUSPENDED" } });
    await linkPendingClubLeader(candidate.id);
    await prisma.user.update({ where: { id: candidate.id }, data: { status: "ACTIVE", deletionRequestedAt: new Date() } });
    await linkPendingClubLeader(candidate.id);
    expect(await prisma.clubApplicationClaim.count()).toBe(0);
  });

  it("편집한 동호회 연락처는 신청 당시 인증 연결 번호를 바꾸지 않는다", async () => {
    const id = await apply();
    await prisma.club.update({ where: { id }, data: { contactInfo: "01089999999" } });
    await approve(id);
    const wrong = await account("01089999999");
    await linkPendingClubLeader(wrong.id);
    expect(await prisma.clubMember.count()).toBe(0);
    const right = await account();
    await linkPendingClubLeader(right.id);
    expect(await prisma.clubApplicationClaim.findUnique({ where: { clubId: id } })).toMatchObject({ userId: right.id });
  });
});

describe("공개 신청 스팸·노출 방지", () => {
  it("서버 입력 검증으로 빈 이름·잘못된 번호를 거절한다", async () => {
    expect((await application({ name: " " })).ok).toBe(false);
    expect((await application({ representativeName: "x" })).ok).toBe(false);
    expect((await application({ contactInfo: "123" })).ok).toBe(false);
    expect(await prisma.club.count()).toBe(0);
  });

  it("동시 중복 제출은 한 건만 저장하고 존재 여부는 공개 응답에 드러내지 않는다", async () => {
    const results = await Promise.all([application(), application({ name: " 공개모임 " }), application()]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await prisma.club.count()).toBe(1);
    expect(await prisma.clubApplicationAttempt.count()).toBe(3);
    const different = await application({ contactInfo: "01089999999", ip: "127.0.0.2" });
    expect(different.ok).toBe(true); // A name alone is not an enumeration oracle.
    expect(await prisma.club.count()).toBe(2);
  });

  it("보류 중복도 접수된 것처럼 응답하고 거절 뒤에는 새 신청을 받는다", async () => {
    const id = await apply();
    const actor = await admin();
    await decideClubApplication({ adminId: actor.id, clubId: id, decision: "HOLD" });
    expect((await application()).ok).toBe(true);
    expect(await prisma.club.count()).toBe(1);
    await decideClubApplication({ adminId: actor.id, clubId: id, decision: "REJECTED" });
    expect((await application()).ok).toBe(true);
    expect(await prisma.club.count()).toBe(2);
  });

  it("허니팟은 저장하지 않고 정상 접수와 같은 성공 상태를 돌려준다", async () => {
    expect((await application({ website: "https://spam.invalid" })).ok).toBe(true);
    expect(await prisma.club.count()).toBe(0);
    expect(await prisma.clubApplicationAttempt.count()).toBe(1);
  });

  it("IP별 시간당 3건은 다른 번호를 써도 우회할 수 없다", async () => {
    for (let n = 0; n < 3; n++) await apply({ contactInfo: `0108999999${n}`, name: `모임${n}` });
    expect(await application({ contactInfo: "01089999999" })).toMatchObject({ ok: false, code: "RATE" });
  });

  it("여러 프로세스처럼 동시에 제출해도 IP 시간당 상한을 넘지 않는다", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, n) => application({ name: `동시모임${n}`, contactInfo: `0108999999${n}` })));
    expect(results.filter((result) => result.ok)).toHaveLength(3);
    expect(await prisma.club.count()).toBe(3);
    expect(await prisma.clubApplicationAttempt.count()).toBe(3);
  });

  it("비관리자는 신청 연락처 열람 쿠키·감사 기록을 만들 수 없다", async () => {
    const id = await apply();
    const { revealClubPhoneAction } = await import("@/app/actions/admin");
    const form = new FormData();
    form.set("clubId", id);
    await revealClubPhoneAction(form);
    expect(await prisma.adminAuditLog.count({ where: { action: "REVEAL_PHONE" } })).toBe(0);
  });

  it("번호별 시간당 3건은 다른 IP를 써도 우회할 수 없다", async () => {
    for (let n = 0; n < 3; n++) await apply({ ip: `127.0.0.${n}`, name: `모임${n}` });
    expect(await application({ ip: "127.0.0.9" })).toMatchObject({ ok: false, code: "RATE" });
  });

  it.each(["ipHash", "phoneHash"] as const)("%s의 최근 24시간 상한 10건도 적용한다", async (key) => {
    await apply();
    const attempt = await prisma.clubApplicationAttempt.findFirstOrThrow();
    await prisma.clubApplicationAttempt.update({ where: { id: attempt.id }, data: { createdAt: new Date(Date.now() - 7_200_000) } });
    await prisma.clubApplicationAttempt.createMany({ data: Array.from({ length: 9 }, (_, n) => ({
      ipHash: key === "ipHash" ? attempt.ipHash : `other-ip-${n}`,
      phoneHash: key === "phoneHash" ? attempt.phoneHash : `other-phone-${n}`,
      createdAt: new Date(Date.now() - 7_200_000),
    })) });
    expect(await application()).toMatchObject({ ok: false, code: "RATE" });
  });

  it("거절·승인 감사 로그에는 한국어 표시용 이름만 남고 전화번호·메모는 남지 않는다", async () => {
    const id = await apply({ name: `모임 ${phone}` });
    const actor = await admin();
    await decideClubApplication({ adminId: actor.id, clubId: id, decision: "HOLD", memo: `전화 010-8123-4567` });
    const log = await prisma.adminAuditLog.findFirstOrThrow({ where: { entityId: id } });
    expect(JSON.stringify(log)).not.toContain(phone);
    expect(JSON.stringify(log)).not.toContain("010-8123-4567");
    expect(log.metadata).toMatchObject({ clubName: "모임 010-****-4567" });
  });
});
