import { beforeEach, describe, expect, it } from "vitest";
import { atKst } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { claimBenefit } from "@/server/benefits";
import { performCheckIn } from "@/server/checkin";
import { acceptInvitation, benefitGate, canViewClubDetails, countActiveMembers, decideClubApplication, issueInvitation, linkPendingClubLeader, listPublicMembers, setClubStatus, updateClubProfile, userHasQualifyingClub } from "@/server/clubs";
import { auditSubject, formatAuditChange } from "@/lib/audit-view";
import { changeStock, createInventoryItem } from "@/server/inventory";
import { registerMember, setUserStatus } from "@/server/members";
import { saveAnnouncement } from "@/server/announcements";
import { canReadTournament } from "@/server/tournaments";
import { ensureDefaultSettings, updateSettings } from "@/server/settings";
import { loadStats } from "@/server/stats";
import { saveTournamentScore } from "@/server/tournaments";
import { sha256 } from "@/lib/crypto";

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
  "AppSetting",
  "User",
];

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.map((table) => `"${table}"`).join(", ")} RESTART IDENTITY CASCADE`);
  await ensureDefaultSettings();
  await updateSettings({ benefitEnabled: true });
});

async function user(phone: string, name: string) {
  return prisma.user.create({ data: { phone, name, nickname: name, status: "ACTIVE", phoneVerifiedAt: new Date() } });
}

async function clubWith(name: string, status: "ACTIVE" | "PENDING", members: { id: string; role: "LEADER" | "MEMBER" }[]) {
  const club = await prisma.club.create({
    data: { name, description: name, representativeName: name, contactInfo: "매장", primaryDays: "월", regularMeeting: "월 20:00", status },
  });
  for (const member of members) {
    await prisma.clubMember.create({
      data: { clubId: club.id, userId: member.id, role: member.role, status: "ACTIVE", source: "ADMIN" },
    });
  }
  return club;
}

async function openQr() {
  await prisma.qrCode.create({
    data: { storeId: "ilsan-gaja24", label: "테스트", tokenHash: sha256("qr-token"), tokenSeal: "unused", isActive: true },
  });
}

async function freeItem(name: string, category: "DRINK" | "SNACK") {
  const admin = await prisma.adminUser.create({
    data: { username: `admin${name}`, passwordHash: "x", name: "관리자" },
  });
  const created = await createInventoryItem({ adminId: admin.id, name, category, unitCost: 700, quantity: 3, isFreeItem: true });
  if (!created.ok) throw new Error(created.message);
  return { adminId: admin.id, itemId: created.data.id };
}

describe("체크인과 무료 혜택", () => {
  it("같은 날 두 번째 체크인은 방문 횟수를 늘리지 않는다", async () => {
    const member = await user("01070000001", "회원");
    const club = await clubWith("활성", "ACTIVE", [{ id: member.id, role: "MEMBER" }]);
    await openQr();
    const first = await performCheckIn({ userId: member.id, clubId: club.id, qrToken: "qr-token" });
    const second = await performCheckIn({ userId: member.id, clubId: club.id, qrToken: "qr-token" });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    expect(await prisma.checkIn.count()).toBe(1);
  });

  it("최소 인원 미만이거나 미승인 동호회는 혜택을 막고, 승인 후 다섯 명이 되면 연다", async () => {
    const people = await Promise.all([1, 2, 3, 4, 5].map((n) => user(`0107000001${n}`, `회원${n}`)));
    const pending = await clubWith("대기", "PENDING", people.slice(0, 5).map((person, index) => ({ id: person.id, role: index === 0 ? "LEADER" as const : "MEMBER" as const })));
    expect(await userHasQualifyingClub(people[0].id)).toBe(false);
    await setClubStatus({ adminId: "admin", clubId: pending.id, status: "ACTIVE" });
    expect(await userHasQualifyingClub(people[0].id)).toBe(true);

    const small = await user("01070000020", "소수");
    await clubWith("새싹", "ACTIVE", [{ id: small.id, role: "LEADER" }]);
    expect(await userHasQualifyingClub(small.id)).toBe(false);
  });

  it("음료나 과자를 고른 뒤에는 다른 동호회로 바꿔도 같은 날 한 번만 받는다", async () => {
    const member = await user("01070000030", "서연");
    const first = await clubWith("한강", "ACTIVE", [
      { id: member.id, role: "MEMBER" },
      { id: (await user("01070000031", "가")).id, role: "MEMBER" },
      { id: (await user("01070000032", "나")).id, role: "MEMBER" },
      { id: (await user("01070000033", "다")).id, role: "MEMBER" },
      { id: (await user("01070000034", "라")).id, role: "LEADER" },
    ]);
    const second = await clubWith("주말", "ACTIVE", [{ id: member.id, role: "MEMBER" }]);
    await prisma.clubMember.createMany({
      data: (await prisma.user.findMany({ where: { phone: { startsWith: "0107000003" }, NOT: { id: member.id } } })).map((person) => ({
        clubId: second.id,
        userId: person.id,
        role: "MEMBER" as const,
        status: "ACTIVE" as const,
        source: "ADMIN" as const,
      })),
    });
    await openQr();
    await performCheckIn({ userId: member.id, clubId: first.id, qrToken: "qr-token" });
    const drink = await freeItem("생수", "DRINK");
    const snack = await freeItem("과자", "SNACK");
    const claimed = await claimBenefit({ userId: member.id, itemId: drink.itemId });
    const again = await claimBenefit({ userId: member.id, itemId: snack.itemId });
    expect(claimed.ok).toBe(true);
    expect(again.ok).toBe(false);
    expect(await prisma.benefitClaim.count({ where: { userId: member.id } })).toBe(1);
    expect(second.id).toBeTruthy();
  });

  it("동시에 두 번 눌러도 재고와 혜택은 한 건만 남는다", async () => {
    const member = await user("01070000040", "동시");
    const others = await Promise.all([1, 2, 3, 4].map((n) => user(`0107000004${n}`, `동${n}`)));
    const club = await clubWith("동시회", "ACTIVE", [{ id: member.id, role: "LEADER" }, ...others.map((person) => ({ id: person.id, role: "MEMBER" as const }))]);
    await openQr();
    await performCheckIn({ userId: member.id, clubId: club.id, qrToken: "qr-token" });
    const drink = await freeItem("동시음료", "DRINK");
    const [left, right] = await Promise.all([
      claimBenefit({ userId: member.id, itemId: drink.itemId }),
      claimBenefit({ userId: member.id, itemId: drink.itemId }),
    ]);
    expect([left.ok, right.ok].filter(Boolean)).toHaveLength(1);
    const item = await prisma.inventoryItem.findUnique({ where: { id: drink.itemId } });
    expect(item?.quantityOnHand).toBe(2);
    expect(await prisma.benefitClaim.count()).toBe(1);
  });
});

describe("권한과 재고, 통계", () => {
  it("회원 목록에는 전화번호가 없고 다른 동호회장은 정보를 고칠 수 없다", async () => {
    const leader = await user("01070000050", "회장");
    const member = await user("01070000051", "회원");
    const other = await user("01070000052", "다른회장");
    const club = await clubWith("우리", "ACTIVE", [
      { id: leader.id, role: "LEADER" },
      { id: member.id, role: "MEMBER" },
    ]);
    const foreign = await clubWith("다른", "ACTIVE", [{ id: other.id, role: "LEADER" }]);
    const listed = await listPublicMembers(club.id);
    expect(JSON.stringify(listed)).not.toContain("01070000051");
    expect(listed[0]).not.toHaveProperty("phone");
    const denied = await updateClubProfile({
      actorUserId: other.id,
      clubId: club.id,
      name: "탈취",
      description: "안 됨",
      contactInfo: "없음",
      primaryDays: "월",
      regularMeeting: "월",
    });
    expect(denied.ok).toBe(false);
    expect((await prisma.club.findUnique({ where: { id: foreign.id } }))?.name).toBe("다른");
  });

  it("정지된 회원은 체크인할 수 없고 재고 입고는 수량을 바꾼다", async () => {
    const member = await user("01070000060", "정지대상");
    const club = await clubWith("정지테스트", "ACTIVE", [{ id: member.id, role: "MEMBER" }]);
    const admin = await prisma.adminUser.create({ data: { username: "stockadmin", passwordHash: "x", name: "관리자" } });
    await setUserStatus({ adminId: admin.id, userId: member.id, status: "SUSPENDED" });
    await openQr();
    const checkIn = await performCheckIn({ userId: member.id, clubId: club.id, qrToken: "qr-token" });
    expect(checkIn.ok).toBe(false);
    const item = await createInventoryItem({ adminId: admin.id, name: "캔음료", category: "DRINK", unitCost: 1000, quantity: 4, isFreeItem: false });
    if (!item.ok) throw new Error(item.message);
    const stock = await changeStock({ adminId: admin.id, itemId: item.data.id, delta: 2, type: "INBOUND", note: "입고" });
    expect(stock.ok).toBe(true);
    if (stock.ok) expect(stock.data.quantityOnHand).toBe(6);
  });

  it("다른 동호회 운영진은 점수를 넣을 수 없고 평일 저녁과 주말을 나눈다", async () => {
    const leader = await user("01070000070", "점수회장");
    const outsider = await user("01070000071", "외부");
    const club = await clubWith("점수", "ACTIVE", [{ id: leader.id, role: "LEADER" }]);
    await clubWith("외부회", "ACTIVE", [{ id: outsider.id, role: "LEADER" }]);
    const tournament = await prisma.tournament.create({
      data: { name: "대회", clubId: club.id, eventDate: atKst(2026, 10, 18, 10), format: "스트로크" },
    });
    const participant = await prisma.tournamentParticipant.create({ data: { tournamentId: tournament.id, displayName: "참가자" } });
    const denied = await saveTournamentScore({ tournamentId: tournament.id, participantId: participant.id, score: 80, userId: outsider.id });
    expect(denied.ok).toBe(false);
    const saved = await saveTournamentScore({ tournamentId: tournament.id, participantId: participant.id, score: 80, userId: leader.id });
    expect(saved.ok).toBe(true);

    await prisma.checkIn.create({
      data: { userId: leader.id, clubId: club.id, storeId: "ilsan-gaja24", kstDate: "2026-10-23", checkedInAt: atKst(2026, 10, 23, 19) },
    });
    await prisma.checkIn.create({
      data: { userId: outsider.id, clubId: club.id, storeId: "ilsan-gaja24", kstDate: "2026-10-24", checkedInAt: atKst(2026, 10, 24, 11) },
    });
    const stats = await loadStats(atKst(2026, 10, 1), atKst(2026, 11, 1));
    expect(stats.weekdayEvening).toBe(1);
    expect(stats.weekend).toBe(1);
    expect(stats.totalCheckIns).toBe(2);
  });

  it("초대 링크는 바로 활성 회원이 되고 회장이 아니면 만들 수 없다", async () => {
    const leader = await user("01070000080", "초대회장");
    const member = await user("01070000081", "초대회원");
    const guest = await user("01070000082", "손님");
    const club = await clubWith("초대", "ACTIVE", [
      { id: leader.id, role: "LEADER" },
      { id: member.id, role: "MEMBER" },
    ]);
    const denied = await issueInvitation({ actorUserId: member.id, clubId: club.id });
    expect(denied.ok).toBe(false);
    const issued = await issueInvitation({ actorUserId: leader.id, clubId: club.id });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    const token = decodeURIComponent(issued.data.url.split("/invite/")[1]?.split("?")[0] ?? "");
    const joined = await acceptInvitation({ userId: guest.id, token, clubId: club.id });
    expect(joined.ok).toBe(true);
    const membership = await prisma.clubMember.findUnique({ where: { clubId_userId: { clubId: club.id, userId: guest.id } } });
    expect(membership?.status).toBe("ACTIVE");
    expect(membership?.source).toBe("INVITE");
  });

  it("운영 중이 아닌 동호회는 체크인을 거절하고, 소속이 없는 일반 회원도 거절한다", async () => {
    const member = await user("01070000090", "정지회");
    const pendingPerson = await user("01070000092", "대기");
    const solo = await user("01070000091", "무소속");
    const suspended = await clubWith("정지동호회", "ACTIVE", [{ id: member.id, role: "MEMBER" }]);
    await prisma.club.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });
    const pending = await clubWith("대기동호회", "PENDING", [{ id: pendingPerson.id, role: "LEADER" }]);
    await openQr();
    const denied = await performCheckIn({ userId: member.id, clubId: suspended.id, qrToken: "qr-token" });
    const pendingDenied = await performCheckIn({ userId: pendingPerson.id, clubId: pending.id, qrToken: "qr-token" });
    const store = await performCheckIn({ userId: solo.id, qrToken: "qr-token" });
    expect(denied.ok).toBe(false);
    expect(pendingDenied.ok).toBe(false);
    expect(store.ok).toBe(false);
    expect((await performCheckIn({ userId: solo.id, clubId: suspended.id, qrToken: "qr-token" })).ok).toBe(false);
    expect(await prisma.checkIn.count({ where: { userId: solo.id } })).toBe(0);
    const drink = await freeItem("무소속음료", "DRINK");
    expect((await claimBenefit({ userId: solo.id, itemId: drink.itemId })).ok).toBe(false);
    expect(await prisma.checkIn.count({ where: { userId: member.id } })).toBe(0);
  });

  it("최소 인원 미만은 운영 중으로 승인하지 않고, 이미 운영 중이면 유지한다", async () => {
    const people = await Promise.all([1, 2, 3, 4].map((n) => user(`0107000010${n}`, `소${n}`)));
    const small = await clubWith(
      "소수승인",
      "PENDING",
      people.map((person, index) => ({ id: person.id, role: index === 0 ? ("LEADER" as const) : ("MEMBER" as const) })),
    );
    const admin = await prisma.adminUser.create({ data: { username: "minadmin", passwordHash: "x", name: "관리자" } });
    const denied = await setClubStatus({ adminId: admin.id, clubId: small.id, status: "ACTIVE" });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.message).toBe("활성화에는 최소 5명의 인증 회원이 필요합니다(현재 4명)");
    expect((await prisma.club.findUnique({ where: { id: small.id } }))?.status).toBe("PENDING");
    const kept = await setClubStatus({ adminId: admin.id, clubId: small.id, status: "PENDING" });
    expect(kept.ok).toBe(true);
    const already = await clubWith("유지동호회", "ACTIVE", [{ id: (await user("01070000109", "유지")).id, role: "LEADER" }]);
    const still = await setClubStatus({ adminId: admin.id, clubId: already.id, status: "ACTIVE" });
    expect(still.ok).toBe(true);
    expect((await prisma.club.findUnique({ where: { id: already.id } }))?.status).toBe("ACTIVE");
  });

  it("정지된 회원은 최소 인원에서 빠지고, 정지를 풀면 다시 포함된다", async () => {
    const people = await Promise.all([1, 2, 3, 4, 5].map((n) => user(`0107000021${n}`, `인원${n}`)));
    const club = await clubWith(
      "인원동호회",
      "ACTIVE",
      people.map((person, index) => ({ id: person.id, role: index === 0 ? ("LEADER" as const) : ("MEMBER" as const) })),
    );
    const admin = await prisma.adminUser.create({ data: { username: "suspendcount", passwordHash: "x", name: "관리자" } });
    expect(await countActiveMembers(club.id)).toBe(5);
    expect((await benefitGate(club.id)).eligible).toBe(true);
    expect((await setUserStatus({ adminId: admin.id, userId: people[4].id, status: "SUSPENDED" })).ok).toBe(true);
    const blocked = await benefitGate(club.id);
    expect(blocked.activeCount).toBe(4);
    expect(blocked.eligible).toBe(false);
    await openQr();
    expect((await performCheckIn({ userId: people[0].id, clubId: club.id, qrToken: "qr-token" })).ok).toBe(true);
    const drink = await freeItem("정지후음료", "DRINK");
    expect((await claimBenefit({ userId: people[0].id, itemId: drink.itemId })).ok).toBe(false);
    await prisma.club.update({ where: { id: club.id }, data: { status: "PENDING" } });
    const denied = await setClubStatus({ adminId: admin.id, clubId: club.id, status: "ACTIVE" });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.message).toBe("활성화에는 최소 5명의 인증 회원이 필요합니다(현재 4명)");
    expect((await setUserStatus({ adminId: admin.id, userId: people[4].id, status: "ACTIVE" })).ok).toBe(true);
    expect(await countActiveMembers(club.id)).toBe(5);
    expect((await setClubStatus({ adminId: admin.id, clubId: club.id, status: "ACTIVE" })).ok).toBe(true);
    expect((await benefitGate(club.id)).eligible).toBe(true);
  });

  it("동호회 없이도 가입되고 공지 감사 로그는 생성된 id를 남긴다", async () => {
    const created = await registerMember({
      phone: "01070000110",
      name: "무소속",
      nickname: "무소속",
      agreeTerms: true,
      agreePrivacy: true,
      ip: "127.0.0.1",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(await prisma.clubMember.count({ where: { userId: created.data.userId } })).toBe(0);

    const admin = await prisma.adminUser.create({ data: { username: "noticeadmin", passwordHash: "x", name: "관리자" } });
    const id = await saveAnnouncement({
      adminId: admin.id,
      title: "안내",
      body: "내용입니다",
      imageId: null,
      scope: "GLOBAL",
      clubId: null,
      status: "PUBLISHED",
    });
    const log = await prisma.adminAuditLog.findFirst({ where: { action: "NOTICE_CREATE" } });
    expect(log?.entityId).toBe(id);
    expect(log?.entityId).not.toBe("new");
  });

  it("동호회 대회 순위는 그 회원과 관리자만 보고, 매장 대회는 로그인한 회원이 본다", async () => {
    const member = await user("01070000120", "회원");
    const outsider = await user("01070000121", "외부");
    const club = await clubWith("대회회", "ACTIVE", [{ id: member.id, role: "MEMBER" }]);
    expect(await canReadTournament({ clubId: club.id, userId: outsider.id, isAdmin: false })).toBe(false);
    expect(await canReadTournament({ clubId: club.id, userId: member.id, isAdmin: false })).toBe(true);
    expect(await canReadTournament({ clubId: club.id, userId: null, isAdmin: true })).toBe(true);
    expect(await canReadTournament({ clubId: null, userId: outsider.id, isAdmin: false })).toBe(true);
    expect(await canReadTournament({ clubId: null, userId: null, isAdmin: false })).toBe(false);
  });

  it("기존 계정에 연결된 신청은 연락처와 달라도 회장과 승인 후 혜택 정책을 유지한다", async () => {
    const applicant = await user("01070000301", "기존신청자");
    const stranger = await user("01070000309", "연락처계정");
    const club = await prisma.club.create({ data: {
      name: "기존모임", description: "", representativeName: "신청자", contactInfo: stranger.phone,
      applicationPhone: stranger.phone, primaryDays: "", regularMeeting: "", status: "PENDING",
      members: { create: { userId: applicant.id, role: "LEADER", status: "ACTIVE", source: "APPLICATION" } },
      applicationClaim: { create: { userId: applicant.id } },
    } });
    const admin = await prisma.adminUser.create({ data: { username: "legacyadmin", passwordHash: "x", name: "관리자" } });
    expect((await issueInvitation({ actorUserId: applicant.id, clubId: club.id })).ok).toBe(false);
    expect((await decideClubApplication({ adminId: admin.id, clubId: club.id, decision: "ACTIVE" })).ok).toBe(true);
    await linkPendingClubLeader(stranger.id);
    expect(await prisma.clubMember.count({ where: { clubId: club.id } })).toBe(1);
    expect((await issueInvitation({ actorUserId: applicant.id, clubId: club.id })).ok).toBe(true);
    expect((await benefitGate(club.id)).eligible).toBe(false);
    for (let n = 0; n < 4; n++) {
      const extra = await user(`0107000031${n}`, `추가${n}`);
      await prisma.clubMember.create({ data: { clubId: club.id, userId: extra.id, status: "ACTIVE" } });
    }
    expect((await benefitGate(club.id)).eligible).toBe(true);
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: "CLUB_APPLICATION", entityId: club.id } });
    expect(formatAuditChange(audit?.metadata, "CLUB_APPLICATION")).toContain("상태: 접수 대기 → 승인");
    expect(auditSubject("Club", audit?.metadata)).toBe("동호회 기존모임");
    expect(await canViewClubDetails(applicant.id, club.id)).toBe(true);
    expect(JSON.stringify(await listPublicMembers(club.id))).not.toContain("010");
  });
});

it("credits one personal reward for simultaneous club member check-ins with daily gifts off", async () => {
  await updateSettings({ benefitEnabled: false });
  const member = await user("01055554444", "General");
  const club = await clubWith("개인 실적", "ACTIVE", [{ id: member.id, role: "MEMBER" }]);
  await openQr();
  const rule = await prisma.memberRewardRule.create({
    data: { name: "Coupon", quantity: 1, unit: "ticket", target: 1, monthly: false, recurring: true, active: true },
  });
  try {
    const attempts = await Promise.all([1, 2].map(() => performCheckIn({ userId: member.id, clubId: club.id, qrToken: "qr-token" })));
    expect(attempts.filter(result => result.ok)).toHaveLength(1);
    expect(await prisma.memberGrant.count({ where: { userId: member.id, ruleId: rule.id, cancelled: false } })).toBe(1);
    expect((await claimBenefit({ userId: member.id, itemId: "disabled" })).ok).toBe(false);
  } finally {
    await prisma.memberGrant.deleteMany({ where: { ruleId: rule.id } });
    await prisma.memberRewardRule.delete({ where: { id: rule.id } });
  }
});

it("does not grant a personal reward outside the configured event window", async () => {
  const member = await user("01055556666", "Period");
  const club = await clubWith("기간 실적", "ACTIVE", [{ id: member.id, role: "MEMBER" }]);
  await openQr();
  const rule = await prisma.memberRewardRule.create({
    data: {
      name: "기간상품", quantity: 1, unit: "개", target: 1, monthly: false, recurring: false,
      active: true, startsOn: "2099-01-01", endsOn: "2099-12-31",
    },
  });
  try {
    const result = await performCheckIn({ userId: member.id, clubId: club.id, qrToken: "qr-token" });
    expect(result.ok).toBe(true);
    expect(await prisma.memberGrant.count({ where: { userId: member.id, ruleId: rule.id } })).toBe(0);
  } finally {
    await prisma.memberGrant.deleteMany({ where: { ruleId: rule.id } });
    await prisma.memberRewardRule.delete({ where: { id: rule.id } });
  }
});
