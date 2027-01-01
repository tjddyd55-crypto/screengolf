import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { adminCreateClub, adminUpdateClub, adminDeactivateClub, adminAddClubMember, adminSetClubRole, adminIssueClubInvitation, adminRevokeClubInvitation } from "@/server/admin-clubs";
import { acceptInvitation, benefitGate, issueInvitation, setClubStatus, createClubApplication, decideClubApplication } from "@/server/clubs";
import { registerMember } from "@/server/members";
import { performCheckIn } from "@/server/checkin";
import { claimBenefit } from "@/server/benefits";
import { ensureDefaultSettings, updateSettings } from "@/server/settings";
import { randomToken, sha256 } from "@/lib/crypto";
import { ADMIN_COOKIE, MEMBER_COOKIE } from "@/server/auth/cookie-names";
const cookies = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => cookies.has(name) ? { value: cookies.get(name) } : undefined }), headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
let adminId: string;
const info = { name: "직접등록모임", representativeName: "미가입대표", description: "소개" };
async function create() {
  const result = await adminCreateClub({ adminId, ...info });
  if (!result.ok) throw Error(result.message);
  return result.data.clubId;
}
async function member(n: number) {
  const result = await registerMember({ phone: `0108765432${n}`, name: `회원${n}`, nickname: `회원${n}`, agreeTerms: true, agreePrivacy: true, ip: "127.0.0.1" });
  if (!result.ok) throw Error(result.message);
  return result.data.userId;
}
async function session(userId?: string, ownerId?: string) {
  const token = randomToken();
  await prisma.session.create({ data: { userId, adminId: ownerId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3_600_000) } });
  cookies.set(ownerId ? ADMIN_COOKIE : MEMBER_COOKIE, token);
}
function form(values: Record<string, string>) { const data = new FormData(); for (const [k,v] of Object.entries(values)) data.set(k,v); return data; }

beforeEach(async () => {
  cookies.clear();
  await prisma.$executeRawUnsafe('TRUNCATE "Club", "User", "AdminUser", "AppSetting", "InventoryItem", "BenefitType", "QrCode", "ClubApplicationAttempt" CASCADE');
  await ensureDefaultSettings();
  await updateSettings({ benefitEnabled: true });
  adminId = (await prisma.adminUser.create({ data: { username: "clubs_admin", passwordHash: "unused", name: "관리자" } })).id;
});

describe("관리자 동호회 직접 등록·관리", () => {
  it("미가입 대표자와 선택 항목 없이 즉시 운영 상태로 생성하되 혜택은 열지 않는다", async () => {
    const clubId = await create();
    expect(await prisma.club.findUnique({ where: { id: clubId } })).toMatchObject({ status: "ACTIVE", representativeName: "미가입대표", contactInfo: "", applicationPhone: null });
    expect((await prisma.club.findUniqueOrThrow({ where: { id: clubId } })).approvedAt).not.toBeNull();
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.clubMember.count()).toBe(0);
    expect(await benefitGate(clubId)).toMatchObject({ eligible: false, activeCount: 0 });
  });

  it("연락처를 정규화하고 서버 검증·동시 중복 등록을 적용한다", async () => {
    expect((await adminCreateClub({ adminId, ...info, name: " ", contactInfo: "bad" })).ok).toBe(false);
    expect((await adminCreateClub({ adminId, ...info, contactInfo: "wrong" })).ok).toBe(false);
    const results = await Promise.all([1,2,3].map(() => adminCreateClub({ adminId, ...info, contactInfo: "010-8765-4321" })));
    expect(results.filter(result => result.ok)).toHaveLength(1);
    expect(await prisma.club.count()).toBe(1);
    expect((await prisma.club.findFirstOrThrow()).contactInfo).toBe("01087654321");
  });

  it("인증 가입 회원 5명 추가 뒤 실제 체크인·혜택을 허용하고 하루 중복 혜택은 차단한다", async () => {
    const clubId = await create();
    const users = [];
    for (let n=1;n<=5;n++) {
      const userId = await member(n); users.push(userId);
      expect((await adminAddClubMember({ adminId, clubId, userId })).ok).toBe(true);
      expect(await benefitGate(clubId)).toMatchObject({ activeCount: n, eligible: n >= 5 });
    }
    const item = await prisma.inventoryItem.create({ data: { name: "생수", category: "DRINK", unitCost: 500, quantityOnHand: 10, isFreeItem: true, benefitType: { create: { name: "생수", category: "DRINK" } } } });
    await prisma.qrCode.create({ data: { storeId: "ilsan-gaja24", label: "검증", tokenHash: sha256("local-checkin"), tokenSeal: "unused", isActive: true } });
    expect((await performCheckIn({ userId: users[0], clubId, qrToken: "local-checkin" })).ok).toBe(true);
    expect((await claimBenefit({ userId: users[0], itemId: item.id })).ok).toBe(true);
    expect((await claimBenefit({ userId: users[0], itemId: item.id })).ok).toBe(false);
    expect(await prisma.benefitClaim.count()).toBe(1);
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).quantityOnHand).toBe(9);
    await prisma.user.update({ where: { id: users[4] }, data: { status: "SUSPENDED" } });
    expect(await benefitGate(clubId)).toMatchObject({ activeCount: 4, eligible: false });
  });

  it("가입 후 대표자를 회장으로 지정하고 회장 변경 때 기존 회원 자격을 보존한다", async () => {
    const clubId = await create(); const first = await member(1), second = await member(2);
    expect((await adminSetClubRole({ adminId, clubId, userId: first, role: "LEADER" })).ok).toBe(false);
    for (const userId of [first,second]) await adminAddClubMember({ adminId, clubId, userId });
    expect((await adminSetClubRole({ adminId, clubId, userId: first, role: "LEADER" })).ok).toBe(true);
    expect((await issueInvitation({ actorUserId: first, clubId })).ok).toBe(true);
    await adminSetClubRole({ adminId, clubId, userId: second, role: "LEADER" });
    expect(await prisma.clubMember.count({ where: { clubId } })).toBe(2);
    expect(await prisma.clubMember.findUnique({ where: { clubId_userId: { clubId, userId: first } } })).toMatchObject({ role: "MEMBER", status: "ACTIVE" });
    expect(await prisma.clubMember.count({ where: { clubId, role: "LEADER" } })).toBe(1);
  });

  it("회장 지정의 동시 요청도 회장을 한 명만 남긴다", async () => {
    const clubId = await create(); const users = [await member(1), await member(2)];
    for (const userId of users) await adminAddClubMember({ adminId, clubId, userId });
    await Promise.all(users.map(userId => adminSetClubRole({ adminId, clubId, userId, role: "LEADER" })));
    expect(await prisma.clubMember.count({ where: { clubId, role: "LEADER" } })).toBe(1);
  });

  it("없는·정지·삭제 대기 회원은 추가하지 않고 중복 추가로 회장 역할을 바꾸지 않는다", async () => {
    const clubId = await create(), userId = await member(1);
    expect((await adminAddClubMember({ adminId, clubId, userId: "missing" })).ok).toBe(false);
    await prisma.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } });
    expect((await adminAddClubMember({ adminId, clubId, userId })).ok).toBe(false);
    await prisma.user.update({ where: { id: userId }, data: { status: "ACTIVE", deletionRequestedAt: new Date() } });
    expect((await adminAddClubMember({ adminId, clubId, userId })).ok).toBe(false);
    await prisma.user.update({ where: { id: userId }, data: { deletionRequestedAt: null } });
    await adminAddClubMember({ adminId, clubId, userId }); await adminSetClubRole({ adminId, clubId, userId, role: "LEADER" });
    expect((await adminAddClubMember({ adminId, clubId, userId })).ok).toBe(false);
    expect((await prisma.clubMember.findFirstOrThrow({ where: { clubId } })).role).toBe("LEADER");
  });

  it("대표자가 없어도 관리자가 초대하고 인증 가입 정책을 거친 회원이 참여한다", async () => {
    const clubId = await create();
    const invited = await adminIssueClubInvitation({ adminId, clubId, days: 14 });
    expect(invited.ok).toBe(true); if (!invited.ok) return;
    const token = new URL(invited.data.url).pathname.split("/").at(-1)!;
    const joined = await registerMember({ phone: "01087654321", name: "대표가입", nickname: "대표가입", agreeTerms: true, agreePrivacy: true, ip: "127.0.0.1", inviteToken: token, inviteClubId: clubId });
    expect(joined.ok).toBe(true);
    expect(await prisma.clubMember.count({ where: { clubId, role: "MEMBER", source: "INVITE" } })).toBe(1);
    const invitation = await prisma.clubInvitation.findFirstOrThrow({ where: { clubId } });
    expect(invitation.createdById).toBe(`admin:${adminId}`);
    expect((await adminRevokeClubInvitation({ adminId, clubId, invitationId: invitation.id })).ok).toBe(true);
    expect((await acceptInvitation({ userId: (await member(2)), token })).ok).toBe(false);
  });

  it("정보 수정은 소유권 연결 번호를 바꾸지 않고 연락처 유지·비우기를 지원한다", async () => {
    const clubId = await create();
    await prisma.club.update({ where: { id: clubId }, data: { applicationPhone: "01087654321", contactInfo: "01087654321" } });
    expect((await adminUpdateClub({ adminId, clubId, name: "수정모임", representativeName: "새대표", description: "수정소개" })).ok).toBe(true);
    expect(await prisma.club.findUnique({ where: { id: clubId } })).toMatchObject({ name: "수정모임", contactInfo: "01087654321", applicationPhone: "01087654321" });
    await adminUpdateClub({ adminId, clubId, name: "수정모임", representativeName: "새대표", contactInfo: "" });
    expect((await prisma.club.findUniqueOrThrow({ where: { id: clubId } })).contactInfo).toBe("");
  });

  it("비활성화는 방문·혜택·회원 기록을 보존하고 가입·초대를 차단하며 재운영이 가능하다", async () => {
    const clubId = await create(), userId = await member(1);
    await adminAddClubMember({ adminId, clubId, userId });
    await prisma.checkIn.create({ data: { clubId, userId, storeId: "ilsan-gaja24", kstDate: "2026-10-26" } });
    const type = await prisma.benefitType.create({ data: { name: "기록", category: "SNACK" } });
    await prisma.benefitClaim.create({ data: { userId, clubId, storeId: "ilsan-gaja24", kstDate: "2026-10-26", benefitTypeId: type.id, itemName: "과자", category: "SNACK", unitCost: 1 } });
    const invite = await adminIssueClubInvitation({ adminId, clubId, days: 1 }); if (!invite.ok) throw Error("invite");
    const token = new URL(invite.data.url).pathname.split("/").at(-1)!;
    expect((await adminDeactivateClub({ adminId, clubId })).ok).toBe(true);
    expect((await prisma.club.findUniqueOrThrow({ where: { id: clubId } })).status).toBe("SUSPENDED");
    expect(await prisma.checkIn.count()).toBe(1); expect(await prisma.benefitClaim.count()).toBe(1); expect(await prisma.clubMember.count()).toBe(1);
    expect((await benefitGate(clubId)).eligible).toBe(false);
    expect((await adminAddClubMember({ adminId, clubId, userId: await member(2) })).ok).toBe(false);
    expect((await adminIssueClubInvitation({ adminId, clubId, days: 1 })).ok).toBe(false);
    expect((await acceptInvitation({ userId, token })).ok).toBe(false);
    expect((await setClubStatus({ adminId, clubId, status: "ACTIVE" })).ok).toBe(true);
    expect((await benefitGate(clubId)).eligible).toBe(false);
    expect((await acceptInvitation({ userId, token })).ok).toBe(false); // Revoked invites stay revoked.
  });

  it("상태 변경으로 정지된 동호회의 아직 미폐기인 초대도 거절한다", async () => {
    const clubId = await create(), userId = await member(1);
    const invite = await adminIssueClubInvitation({ adminId, clubId, days: 1 }); if (!invite.ok) throw Error("invite");
    const token = new URL(invite.data.url).pathname.split("/").at(-1)!;
    await setClubStatus({ adminId, clubId, status: "SUSPENDED" });
    expect((await acceptInvitation({ userId, token })).ok).toBe(false);
    expect(await prisma.clubMember.count()).toBe(0);
  });

  it("일반 회원·없는 관리자·비활성 관리자의 서비스 요청을 모두 거절한다", async () => {
    const userId = await member(1), clubId = await create();
    const inactive = await prisma.adminUser.create({ data: { username: "inactive", passwordHash: "unused", name: "정지", isActive: false } });
    for (const actor of [userId, "missing", inactive.id]) {
      const results = await Promise.all([
        adminCreateClub({ adminId: actor, ...info }), adminUpdateClub({ adminId: actor, clubId, ...info }), adminDeactivateClub({ adminId: actor, clubId }),
        adminAddClubMember({ adminId: actor, clubId, userId }), adminSetClubRole({ adminId: actor, clubId, userId, role: "LEADER" }),
        adminIssueClubInvitation({ adminId: actor, clubId, days: 1 }), adminRevokeClubInvitation({ adminId: actor, clubId, invitationId: "fake" }),
      ]);
      expect(results.every(result => !result.ok && result.code === "FORBIDDEN")).toBe(true);
    }
    expect(await prisma.club.count()).toBe(1);
  });

  it("비로그인·회원 쿠키의 직접 POST API와 서버 액션은 거부하고 관리자 요청만 생성한다", async () => {
    const { POST } = await import("@/app/api/admin/clubs/route");
    const actions = await import("@/app/actions/admin-clubs");
    const userId = await member(1);
    for (const loggedIn of [false,true]) {
      if (loggedIn) await session(userId);
      const response = await POST(new Request("http://localhost/api/admin/clubs", { method: "POST", body: JSON.stringify({ ...info, adminId }) }));
      expect(response.status).toBe(401);
      const data = form({ ...info, clubId: "forged", userId, adminId, confirm: "yes", confirmLeader: "on", role: "LEADER", days: "14" });
      for (const action of Object.values(actions)) expect(await action(null, data)).toEqual({ error: "관리자 로그인이 필요합니다." });
    }
    expect(await prisma.club.count()).toBe(0);
    await session(undefined, adminId);
    expect((await POST(new Request("http://localhost/api/admin/clubs", { method: "POST", body: JSON.stringify(info) }))).status).toBe(201);
    expect(await prisma.club.count()).toBe(1);
    expect((await POST(new Request("http://localhost/api/admin/clubs", { method: "POST", body: "bad json" }))).status).toBe(400);
  });

  it("기존 공개 신청과 관리자 승인·번호 연결을 그대로 유지한다", async () => {
    const applied = await createClubApplication({ name: "신청모임", representativeName: "신청대표", contactInfo: "01087654321", description: "", primaryDays: "", regularMeeting: "", ip: "127.0.0.4" });
    if (!applied.ok || !applied.data.clubId) throw Error("application");
    const userId = await member(1);
    expect(await prisma.clubMember.count()).toBe(0);
    expect((await decideClubApplication({ adminId, clubId: applied.data.clubId, decision: "ACTIVE" })).ok).toBe(true);
    expect(await prisma.clubMember.findFirst({ where: { userId, clubId: applied.data.clubId } })).toMatchObject({ role: "LEADER" });
  });
});
