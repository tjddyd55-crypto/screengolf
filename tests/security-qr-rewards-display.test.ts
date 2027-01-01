import { beforeEach, describe, expect, it } from "vitest";
import { isDemoEnvironmentAllowed, isFailSafeAppEnv } from "@/lib/app-env";
import { isPhoneVerificationRequired, isTestSmsMode } from "@/lib/env";
import { atKst, kstDateString, kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/crypto";
import { syncAdminEnvironment } from "@/server/auth/admin-environment";
import { changeAdminPassword } from "@/server/auth/admin";
import { inspectCheckInQr, performCheckIn, cancelCheckIn, rotateRealtimeQr } from "@/server/checkin";
import { issueRealtimeQrToken } from "@/server/qr-token";
import { clubMonthCheckins, memberMonthCheckins, rankingForMonth } from "@/server/performance";
import { cancelRewardPayout, clubRewardSummary, payReward, recordClubCheckinProgress, saveRewardEvent } from "@/server/rewards";
import { authorizeDisplay, displayRankingPayload, displayEventsPayload, recordHeartbeat, renameDisplayDevice } from "@/server/display-api";
import { displayDeviceTitle, displayModeLabel } from "@/lib/display-device-view";
import { rewardPayoutActionLabel } from "@/lib/labels";
import { ensureDefaultSettings, updateSettings } from "@/server/settings";
import { hash } from "bcryptjs";
import { startupDemoSeedAllowed } from "../scripts/demo-seed-policy.mjs";

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "RewardPayoutHistory", "RewardPayout", "RewardAchievement", "RewardTier", "RewardEventClub", "RewardEvent", "DisplayEvent", "DisplayCommand", "DisplayDevice", "CheckIn", "ClubMember", "Club", "User", "AdminUser", "QrCode", "AppSetting", "Session" CASCADE');
  await ensureDefaultSettings();
});

describe("APP_ENV 안전 처리", () => {
  it("운영·누락·잘못된 값에서는 데모와 테스트 문자를 막는다", () => {
    expect(isDemoEnvironmentAllowed({ APP_ENV: "production" })).toBe(false);
    expect(isDemoEnvironmentAllowed({ APP_ENV: "" })).toBe(false);
    expect(isDemoEnvironmentAllowed({ APP_ENV: "prod" })).toBe(false);
    expect(isFailSafeAppEnv({ APP_ENV: "weird" })).toBe(true);
    expect(isTestSmsMode({ APP_ENV: "production", SMS_MODE: "test" })).toBe(false);
    expect(isTestSmsMode({ APP_ENV: "foo", SMS_MODE: "test" })).toBe(false);
    expect(isPhoneVerificationRequired({ APP_ENV: "", SIGNUP_PHONE_VERIFICATION_REQUIRED: "false" })).toBe(true);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: "foo" })).toBe(false);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: "staging" })).toBe(true);
  });

  it("운영 환경에서는 데모 관리자 환경변수로 계정을 바꾸지 않는다", async () => {
    const admin = await prisma.adminUser.create({ data: { username: "storeadmin", name: "관리자", passwordHash: await hash("OldPass1234", 12) } });
    const result = await syncAdminEnvironment({ APP_ENV: "production", DEMO_ADMIN_USERNAME: "hackedadmin", DEMO_ADMIN_PASSWORD: "NewPass1234" });
    expect(result).toMatchObject({ ok: true, data: { status: "skipped" } });
    expect((await prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } })).username).toBe("storeadmin");
  });

  it("관리자 비밀번호를 바꾸면 기존 세션을 폐기한다", async () => {
    const admin = await prisma.adminUser.create({ data: { username: "storeadmin", name: "관리자", passwordHash: await hash("OldPass1234", 12) } });
    await prisma.session.create({ data: { adminId: admin.id, tokenHash: "abc", expiresAt: new Date(Date.now() + 60_000) } });
    expect((await changeAdminPassword({ adminId: admin.id, currentPassword: "OldPass1234", nextPassword: "NewPass1234", confirmation: "NewPass1234" })).ok).toBe(true);
    expect(await prisma.session.count({ where: { adminId: admin.id } })).toBe(0);
  });
});

async function member(phone: string) {
  return prisma.user.create({ data: { phone, name: phone, nickname: phone, phoneVerifiedAt: new Date() } });
}

let nextClubPhone = 88000000

async function clubWithMembers(name: string, count: number) {
  const users = await Promise.all(Array.from({ length: count }, () => member("010" + nextClubPhone++)));
  const club = await prisma.club.create({ data: { name, description: "", representativeName: "운영", contactInfo: "", primaryDays: "", regularMeeting: "", status: "ACTIVE", approvedAt: new Date() } });
  for (const [index, user] of users.entries()) {
    await prisma.clubMember.create({ data: { clubId: club.id, userId: user.id, role: index === 0 ? "LEADER" : "MEMBER", status: "ACTIVE" } });
  }
  return { club, users };
}

describe("실시간 QR 체크인", () => {
  it("정상 토큰은 여러 회원이 쓸 수 있고 만료·변조·실시간 모드의 고정 QR은 거절한다", async () => {
    const { club, users } = await clubWithMembers("큐알회", 2);
    await updateSettings({ qrMode: "REALTIME", qrTtlSeconds: 60 });
    const settings = await prisma.appSetting.findUniqueOrThrow({ where: { key: "app" } });
    const generation = (settings.value as { qrGeneration: number }).qrGeneration;
    const live = issueRealtimeQrToken({ storeId: "ilsan-gaja24", ttlSeconds: 60, generation });
    expect((await inspectCheckInQr(live.token)).ok).toBe(true);
    expect((await performCheckIn({ userId: users[0]!.id, clubId: club.id, qrToken: live.token })).ok).toBe(true);
    expect((await performCheckIn({ userId: users[1]!.id, clubId: club.id, qrToken: live.token })).ok).toBe(true);
    expect((await performCheckIn({ userId: users[0]!.id, clubId: club.id, qrToken: live.token })).ok).toBe(false);
    const expired = issueRealtimeQrToken({ storeId: "ilsan-gaja24", ttlSeconds: 60, generation, now: new Date(Date.now() - 120_000) });
    expect(await inspectCheckInQr(expired.token)).toMatchObject({ ok: false, reason: "EXPIRED" });
    expect(await inspectCheckInQr(`${live.token}x`)).toMatchObject({ ok: false, reason: "TAMPERED" });
    await prisma.qrCode.create({ data: { storeId: "ilsan-gaja24", label: "고정", tokenHash: sha256("legacy"), tokenSeal: "x", isActive: true } });
    expect(await inspectCheckInQr("legacy")).toMatchObject({ ok: false, reason: "LEGACY_DISABLED" });
    await rotateRealtimeQr();
    expect(await inspectCheckInQr(live.token)).toMatchObject({ ok: false, reason: "EXPIRED" });
    const later = await prisma.user.create({ data: { phone: "01089990001", name: "이후", nickname: "이후", phoneVerifiedAt: new Date() } });
    await prisma.clubMember.create({ data: { clubId: club.id, userId: later.id, role: "MEMBER", status: "ACTIVE", source: "ADMIN" } });
    expect((await performCheckIn({ userId: later.id, clubId: club.id, qrToken: live.token })).ok).toBe(false);
    expect((await performCheckIn({ userId: later.id, clubId: club.id, qrToken: expired.token })).ok).toBe(false);
  });

  it("실시간 QR 토큰은 전광판 API에서만 발급되고 관리자·공개 경로에서는 나오지 않는다", async () => {
    const { GET } = await import("@/app/api/display/v1/qr/route");
    const denied = await GET(new Request("http://localhost/api/display/v1/qr"));
    expect(denied.status).toBe(401);
    expect(await denied.text()).not.toMatch(/rt1\./);
    const allowed = await GET(new Request("http://localhost/api/display/v1/qr?storeId=default", { headers: { authorization: "Bearer test-display-api-key-32chars-min" } }));
    expect(allowed.status).toBe(200);
    const body = await allowed.json() as { token?: string; checkinUrl?: string };
    expect(body.token?.startsWith("rt1.")).toBe(true);
    expect(body.checkinUrl).toContain("/checkin?t=");
    const { readFileSync } = await import("node:fs");
    const sources = [
      "src/app/admin/(console)/qr/page.tsx",
      "src/app/checkin/page.tsx",
      "src/app/error.tsx",
      "src/app/admin/(console)/displays/page.tsx",
      "src/app/api/qr/[id]/png/route.ts",
      "src/app/api/qr/[id]/pdf/route.ts",
    ];
    for (const file of sources) {
      expect(readFileSync(file, "utf8")).not.toContain("currentRealtimeQr");
    }
    expect(readFileSync("src/server/display-api.ts", "utf8")).toContain("currentRealtimeQr");
  });

  it("여러 기기 동시 요청은 하루 한 번만 기록한다", async () => {
    const { club, users } = await clubWithMembers("동시회", 1);
    await updateSettings({ qrMode: "LEGACY" });
    await prisma.qrCode.create({ data: { storeId: "ilsan-gaja24", label: "고정", tokenHash: sha256("legacy"), tokenSeal: "x", isActive: true } });
    const results = await Promise.all([
      performCheckIn({ userId: users[0]!.id, clubId: club.id, qrToken: "legacy" }),
      performCheckIn({ userId: users[0]!.id, clubId: club.id, qrToken: "legacy" }),
    ]);
    expect(results.filter((row) => row.ok)).toHaveLength(1);
    expect(await prisma.checkIn.count()).toBe(1);
  });
});

describe("월간 실적과 상품", () => {
  it("KST 월 경계와 취소·테스트 기록을 구분한다", async () => {
    const { club, users } = await clubWithMembers("실적회", 1);
    const monthEnd = atKst(2026, 1, 31, 23, 30);
    const monthStart = atKst(2026, 2, 1, 0, 10);
    expect(kstDateString(monthEnd)).toBe("2026-01-31");
    expect(kstMonthKey(monthStart)).toBe("2026-02");
    await prisma.checkIn.create({ data: { userId: users[0]!.id, clubId: club.id, storeId: "ilsan-gaja24", kstDate: "2026-01-31", checkedInAt: monthEnd } });
    await prisma.checkIn.create({ data: { userId: users[0]!.id, clubId: club.id, storeId: "ilsan-gaja24", kstDate: "2026-02-01", checkedInAt: monthStart } });
    expect(await clubMonthCheckins(club.id, "2026-01")).toBe(1);
    expect(await clubMonthCheckins(club.id, "2026-02")).toBe(1);
    const cancelled = await prisma.checkIn.findFirstOrThrow({ where: { kstDate: "2026-02-01" } });
    const admin = await prisma.adminUser.create({ data: { username: "perfadmin", passwordHash: "x", name: "관리자" } });
    expect((await cancelCheckIn({ adminId: admin.id, checkInId: cancelled.id, reason: "오체크인" })).ok).toBe(true);
    expect(await clubMonthCheckins(club.id, "2026-02")).toBe(0);
    await prisma.user.update({ where: { id: users[0]!.id }, data: { isTest: true } });
    expect(await memberMonthCheckins(users[0]!.id, "2026-01")).toBe(0);
  });

  it("상품 중복 달성을 막고 지급 기록은 삭제하지 않는다", async () => {
    const { club } = await clubWithMembers("상품회", 5);
    const admin = await prisma.adminUser.create({ data: { username: "rewardadmin", passwordHash: "x", name: "관리자" } });
    const saved = await saveRewardEvent(admin.id, {
      title: "테스트이벤트",
      startsOn: "2020-01-01",
      endsOn: "2099-12-31",
      scope: "ALL",
      minActiveMembers: 5,
      payoutMode: "HIGHEST_ONLY",
      confirmMode: "INSTANT",
      allowDuplicate: false,
      displayPublic: true,
      isActive: true,
      tiers: [{ targetCount: 1, rewardName: "테스트상품", quantity: 1 }],
    });
    expect(saved.ok).toBe(true);
    const month = kstMonthKey();
    await prisma.checkIn.create({ data: { userId: (await prisma.clubMember.findFirstOrThrow({ where: { clubId: club.id } })).userId, clubId: club.id, storeId: "ilsan-gaja24", kstDate: `${month}-15` } });
    await recordClubCheckinProgress(club.id, `${month}-15`);
    await recordClubCheckinProgress(club.id, `${month}-15`);
    expect(await prisma.rewardAchievement.count({ where: { clubId: club.id } })).toBe(1);
    const achievement = await prisma.rewardAchievement.findFirstOrThrow({ where: { clubId: club.id } });
    expect((await payReward({ adminId: admin.id, achievementId: achievement.id, recipientName: "회장" })).ok).toBe(true);
    expect((await payReward({ adminId: admin.id, achievementId: achievement.id, recipientName: "회장" })).ok).toBe(false);
    expect(await prisma.rewardPayout.count()).toBe(1);
    const payout = await prisma.rewardPayout.findFirstOrThrow();
    expect((await cancelRewardPayout({ adminId: admin.id, payoutId: payout.id, reason: "오지급" })).ok).toBe(true);
    expect(await prisma.rewardPayoutHistory.count({ where: { payoutId: payout.id } })).toBe(2);
    expect((await prisma.rewardAchievement.findUniqueOrThrow({ where: { id: achievement.id } })).status).toBe("ACHIEVED");
    expect((await payReward({ adminId: admin.id, achievementId: achievement.id, recipientName: "회장" })).ok).toBe(true);
    expect(await prisma.rewardPayout.count({ where: { achievementId: achievement.id } })).toBe(2);
  });

  it("연말·연초와 탈퇴·이동 후에도 당시 동호회 실적을 보존한다", async () => {
    const first = await clubWithMembers("연말회", 1);
    const second = await clubWithMembers("이동회", 1);
    await prisma.checkIn.create({ data: { userId: first.users[0]!.id, clubId: first.club.id, storeId: "ilsan-gaja24", kstDate: "2025-12-31", checkedInAt: atKst(2025, 12, 31, 23, 50) } });
    await prisma.checkIn.create({ data: { userId: first.users[0]!.id, clubId: first.club.id, storeId: "ilsan-gaja24", kstDate: "2026-01-01", checkedInAt: atKst(2026, 1, 1, 0, 10) } });
    expect(await clubMonthCheckins(first.club.id, "2025-12")).toBe(1);
    expect(await clubMonthCheckins(first.club.id, "2026-01")).toBe(1);
    await prisma.clubMember.updateMany({ where: { clubId: first.club.id, userId: first.users[0]!.id }, data: { status: "WITHDRAWN" } });
    await prisma.clubMember.create({ data: { clubId: second.club.id, userId: first.users[0]!.id, status: "ACTIVE", role: "MEMBER" } });
    expect(await clubMonthCheckins(first.club.id, "2025-12")).toBe(1);
    expect(await clubMonthCheckins(second.club.id, "2026-01")).toBe(0);
  });

  it("누적 지급은 도달한 단계마다 달성 기록을 만든다", async () => {
    const { club, users } = await clubWithMembers("누적회", 5);
    const admin = await prisma.adminUser.create({ data: { username: "cumuladmin", passwordHash: "x", name: "관리자" } });
    expect((await saveRewardEvent(admin.id, {
      title: "누적이벤트",
      startsOn: "2020-01-01",
      endsOn: "2099-12-31",
      scope: "ALL",
      minActiveMembers: 5,
      payoutMode: "CUMULATIVE",
      confirmMode: "INSTANT",
      allowDuplicate: false,
      displayPublic: true,
      isActive: true,
      tiers: [{ targetCount: 1, rewardName: "1단계" }, { targetCount: 2, rewardName: "2단계" }],
    })).ok).toBe(true);
    const month = kstMonthKey();
    await prisma.checkIn.create({ data: { userId: users[0]!.id, clubId: club.id, storeId: "ilsan-gaja24", kstDate: `${month}-02` } });
    await prisma.checkIn.create({ data: { userId: users[1]!.id, clubId: club.id, storeId: "ilsan-gaja24", kstDate: `${month}-03` } });
    await recordClubCheckinProgress(club.id, `${month}-03`);
    expect(await prisma.rewardAchievement.count({ where: { clubId: club.id } })).toBe(2);
  });
});

describe("전광판 API", () => {
  it("인증 키가 없거나 틀리면 거절하고 응답에 개인정보를 넣지 않는다", async () => {
    const denied = authorizeDisplay(new Request("http://localhost/api/display/v1/club-ranking"));
    expect(denied.ok).toBe(false);
    const okAuth = authorizeDisplay(new Request("http://localhost/api/display/v1/club-ranking", { headers: { authorization: "Bearer test-display-api-key-32chars-min" } }));
    expect(okAuth.ok).toBe(true);
    const { club } = await clubWithMembers("공개회", 1);
    await prisma.club.update({ where: { id: club.id }, data: { displayPublic: true } });
    const ranking = await displayRankingPayload(kstMonthKey());
    const text = JSON.stringify(ranking);
    expect(text).not.toMatch(/010/);
    expect(text).not.toMatch(/phone|memberId|userId|nickname/);
    expect(ranking.clubs[0]?.clubKey).toBeTruthy();
    expect(ranking.clubs[0]?.clubKey).not.toBe(club.id);
    const events = await displayEventsPayload(0);
    expect(events.cursor).toBeGreaterThanOrEqual(0);
    expect(await rankingForMonth()).toBeTruthy();
  });

  it("회원 요약·관리 실적·전광판 순위가 같은 월 실적과 다음 목표를 쓴다", async () => {
    const { club, users } = await clubWithMembers("일치회", 5);
    await prisma.club.update({ where: { id: club.id }, data: { displayPublic: true } });
    const admin = await prisma.adminUser.create({ data: { username: "alignadmin", passwordHash: "x", name: "관리자" } });
    expect((await saveRewardEvent(admin.id, {
      title: "월간목표",
      startsOn: "2020-01-01",
      endsOn: "2099-12-31",
      scope: "ALL",
      minActiveMembers: 5,
      payoutMode: "HIGHEST_ONLY",
      confirmMode: "INSTANT",
      allowDuplicate: false,
      displayPublic: true,
      isActive: true,
      tiers: [
        { targetCount: 30, rewardName: "골프공 1세트" },
        { targetCount: 50, rewardName: "장갑" },
        { targetCount: 100, rewardName: "이용권" },
      ],
    })).ok).toBe(true);
    const month = kstMonthKey();
    await prisma.checkIn.create({ data: { userId: users[0]!.id, clubId: club.id, storeId: "ilsan-gaja24", kstDate: `${month}-02` } });
    await prisma.checkIn.create({ data: { userId: users[1]!.id, clubId: club.id, storeId: "ilsan-gaja24", kstDate: `${month}-03` } });
    const summary = await clubRewardSummary(club.id, month);
    const ranking = await displayRankingPayload(month);
    const row = ranking.clubs.find((item) => item.name === "일치회");
    expect(summary.checkins).toBe(2);
    expect(summary.progress.target).toBe(30);
    expect(summary.progress.remaining).toBe(28);
    expect(row?.checkins).toBe(summary.checkins);
    expect(row?.target).toBe(summary.progress.target);
    expect(row?.remaining).toBe(summary.progress.remaining);
    expect(row?.nextReward).toBe(summary.progress.nextReward);
  });

  it("지급 이력과 전광판 장비 이름은 한국어로 보여 준다", async () => {
    expect(rewardPayoutActionLabel("PAID")).toBe("지급 완료");
    expect(rewardPayoutActionLabel("CANCELLED")).toBe("지급 취소");
    expect(displayModeLabel("club_qr")).toBe("동호회 QR 체크인");
    expect(displayDeviceTitle({ adminLabel: "", label: "", unit: "", screen: "display-1" })).toBe("1번 모니터(display-1)");
    expect(displayDeviceTitle({ adminLabel: "", label: "입구 PC", unit: "display-1", screen: "display-1" })).toBe("입구 PC · display-1");
    await recordHeartbeat({ deviceId: "abc123", screen: "display-1", mode: "club_qr", label: "입구 PC", unit: "display-1" });
    expect(await renameDisplayDevice("abc123", "입구 왼쪽")).toBe(true);
    await recordHeartbeat({ deviceId: "abc123", screen: "display-1", mode: "club_qr", label: "입구 PC", unit: "display-1" });
    const saved = await prisma.displayDevice.findUniqueOrThrow({ where: { deviceId: "abc123" } });
    expect(saved.adminLabel).toBe("입구 왼쪽");
    expect(saved.label).toBe("입구 PC");
  });
});
