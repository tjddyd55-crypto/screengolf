import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { formatKstDateTime, kstDateString } from "../../src/lib/kst";
import { enableDailyBenefitsForTest } from "./benefit-settings";

for (const line of readFileSync(".env", "utf8").split("\n")) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
}

const prisma = new PrismaClient();
const TEST_CODE = "135790";

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function resetSms(): Promise<void> {
  await prisma.phoneVerification.deleteMany();
  await prisma.verificationGuard.deleteMany();
}

async function loginAdmin(page: Page): Promise<void> {
  await page.goto("/admin/login");
  await page.locator('input[name="username"]').fill("demoadmin");
  await page.locator('input[name="password"]').fill("DemoAdmin1234");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function loginMember(page: Page, phone: string): Promise<void> {
  await resetSms();
  await page.goto("/login");
  await page.getByTestId("login-phone").fill(phone);
  await page.getByRole("button", { name: "인증번호 받기" }).click();
  await page.getByTestId("login-code").fill(TEST_CODE);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function signupInvite(page: Page, phone: string, name: string, invite: string): Promise<void> {
  await resetSms();
  await page.goto(invite);
  await page.getByRole("link", { name: "가입하고 참여" }).click();
  await page.getByTestId("join-phone").fill(phone);
  await page.getByRole("button", { name: "인증번호 받기" }).click();
  await page.getByTestId("join-code").fill(TEST_CODE);
  await page.getByRole("button", { name: "인증하기" }).click();
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="nickname"]').fill(name);
  await page.locator('input[name="agreeTerms"]').check();
  await page.locator('input[name="agreePrivacy"]').check();
  await page.getByRole("button", { name: "가입 완료" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function applyClub(page: Page, name: string, phone: string): Promise<string> {
  await page.goto("/clubs/apply");
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="representativeName"]').fill("회귀운영");
  await page.locator('input[name="contactPhone"]').fill(phone);
  await page.getByRole("button", { name: "동호회 신청하기" }).click();
  await expect(page.getByTestId("apply-done")).toBeVisible();
  const club = await prisma.club.findFirstOrThrow({ where: { name } });
  return club.id;
}

test("재고 입고·조정·실사와 한국어 이동 내역", async ({ page }) => {
  const name = `회귀재고${String(Date.now()).slice(-6)}`;
  await loginAdmin(page);
  await page.goto("/admin/inventory");
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="unitCost"]').fill("800");
  await page.locator('input[name="quantity"]').fill("4");
  await page.getByRole("button", { name: "품목 등록" }).click();
  await expect(page.getByText(name)).toBeVisible();
  const item = await prisma.inventoryItem.findFirstOrThrow({ where: { name } });
  const card = page.locator("li").filter({ hasText: name });
  await card.locator('select[name="type"]').selectOption("INBOUND");
  await card.locator('input[name="delta"]').fill("3");
  await card.getByRole("button", { name: "수량 반영" }).click();
  await expect(card.getByText("예상 잔량 7")).toBeVisible();
  await card.locator('select[name="type"]').selectOption("ADJUSTMENT");
  await card.locator('input[name="delta"]').fill("-2");
  await card.getByRole("button", { name: "수량 반영" }).click();
  await expect(card.getByText("예상 잔량 5")).toBeVisible();
  await card.locator('input[name="actualQty"]').fill("4");
  await card.getByRole("button", { name: "실사 기록" }).click();
  await expect(card.getByText("최근 실사 차이 -1")).toBeVisible();
  await page.goto(`/admin/inventory/${item.id}`);
  const movements = page.getByTestId("movement-list");
  await expect(movements).toContainText("초기");
  await expect(movements).toContainText("입고");
  await expect(movements).toContainText("조정");
  await expect(movements).toContainText("실사");
  await expect(movements).not.toContainText("INBOUND");
  await expect(movements).not.toContainText("AUDIT");
});

test("대회 등록·점수·순위와 PDF 다운로드", async ({ page }) => {
  const name = `회귀대회${String(Date.now()).slice(-6)}`;
  await loginAdmin(page);
  await page.goto("/admin/tournaments");
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="eventDate"]').fill("2026-12-31");
  await page.locator('input[name="participants"]').fill("김민수, 이서연");
  await page.getByRole("button", { name: "대회 등록" }).click();
  await expect(page.getByText(name)).toBeVisible();
  await page.getByRole("link", { name: new RegExp(name) }).click();
  const kim = page.locator("form").filter({ hasText: "김민수" });
  await kim.locator('input[name="score"]').fill("82");
  await kim.getByRole("button", { name: "점수 저장" }).click();
  const lee = page.locator("form").filter({ hasText: "이서연" });
  await lee.locator('input[name="score"]').fill("75");
  await lee.getByRole("button", { name: "점수 저장" }).click();
  await expect(page.getByTestId("admin-standings")).toContainText("1위 이서연 75");
  await expect(page.getByTestId("admin-standings")).toContainText("2위 김민수 82");
  const tournament = await prisma.tournament.findFirstOrThrow({ where: { name } });
  const pdf = await page.request.get(`/api/tournaments/${tournament.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  const body = await pdf.body();
  expect(body.subarray(0, 4).toString()).toBe("%PDF");
});

test("공지 작성과 삭제", async ({ page }) => {
  const title = `회귀공지${String(Date.now()).slice(-6)}`;
  await loginAdmin(page);
  await page.goto("/admin/announcements");
  await page.locator('input[name="title"]').fill(title);
  await page.locator('textarea[name="body"]').fill("회귀 검증용 공지입니다.");
  await page.getByRole("button", { name: "저장" }).click();
  const notice = page.locator("li").filter({ hasText: title });
  await expect(notice).toBeVisible();
  await notice.getByRole("link", { name: "삭제" }).click();
  await page.getByRole("button", { name: "삭제 확인" }).click();
  await expect(page.getByText(title)).toHaveCount(0);
});

test("정기모임은 한국 시간으로 저장되고 표시된다", async ({ page }) => {
  await loginMember(page, "01011110001");
  await page.goto("/leader/meetings");
  const title = `연말모임${String(Date.now()).slice(-6)}`;
  await page.locator('input[name="title"]').fill(title);
  await page.locator('input[name="startsAt"]').fill("2026-12-31T20:30");
  await page.getByRole("button", { name: "등록" }).click();
  await expect(page.getByText(new RegExp(`${title} · 2026\\. 12\\. 31\\. 20:30`))).toBeVisible();
  const event = await prisma.clubEvent.findFirstOrThrow({ where: { title }, orderBy: { createdAt: "desc" } });
  expect(formatKstDateTime(event.startsAt)).toContain("20:30");
  expect(formatKstDateTime(event.startsAt)).toMatch(/12.\s*31/);
});

test("통계 화면과 CSV 다운로드", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/admin/stats");
  await expect(page.getByRole("heading", { name: "통계·보고서" })).toBeVisible();
  await expect(page.getByText("체크인 횟수를 매출로 보지 않습니다")).toBeVisible();
  const csv = await page.request.get("/api/admin/stats.csv?preset=month");
  expect(csv.status()).toBe(200);
  const text = await csv.text();
  expect(text).toContain("체크인 횟수");
  expect(text).toContain("날짜,체크인");
});

test("감사 로그 화면은 한국 시간으로 표시한다", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/admin/audit");
  await expect(page.getByRole("heading", { name: "감사 로그" })).toBeVisible();
  await expect(page.getByText("시각은 한국 시간입니다")).toBeVisible();
  const latest = await prisma.adminAuditLog.findFirst({ orderBy: { createdAt: "desc" } });
  expect(latest).toBeTruthy();
  await expect(page.getByText(formatKstDateTime(latest!.createdAt)).first()).toBeVisible();
});

test("초대 링크로 가입하면 해당 동호회에 들어간다", async ({ page, browser }) => {
  const suffix = String(Date.now()).slice(-6);
  const phone = `01071${suffix}`;
  await loginMember(page, "01011110001");
  await page.goto("/leader/invites");
  await page.getByRole("button", { name: "링크 발급" }).click();
  const inviteText = page.getByText(/\/invite\//).first();
  await expect(inviteText).toBeVisible();
  const invite = (await inviteText.textContent())?.trim() ?? "";
  expect(invite).toContain("/invite/");
  const guest = await browser.newPage();
  await signupInvite(guest, phone, `초대회원${suffix}`, invite!);
  const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
  const membership = await prisma.clubMember.findFirst({ where: { userId: user.id, status: "ACTIVE" } });
  expect(membership).toBeTruthy();
  await guest.close();
});

test("동호회 신청 승인·보류·거절", async ({ page }) => {
  const suffix = String(Date.now()).slice(-6);
  await prisma.clubApplicationAttempt.deleteMany();
  await page.goto("/");
  const approveId = await applyClub(page, `회귀승인${suffix}`, `01072${suffix}`);
  const holdId = await applyClub(page, `회귀보류${suffix}`, `01073${suffix}`);
  const rejectId = await applyClub(page, `회귀거절${suffix}`, `01074${suffix}`);
  await loginAdmin(page);
  await page.goto(`/admin/clubs/${approveId}?decision=approve`);
  await page.getByRole("button", { name: "승인 확인" }).click();
  await expect.poll(async () => (await prisma.club.findUniqueOrThrow({ where: { id: approveId } })).status).toBe("ACTIVE");
  await page.goto(`/admin/clubs/${holdId}?decision=hold`);
  await page.getByRole("button", { name: "보류 확인" }).click();
  await expect.poll(async () => (await prisma.club.findUniqueOrThrow({ where: { id: holdId } })).status).toBe("HOLD");
  await page.goto(`/admin/clubs/${rejectId}?decision=reject`);
  await page.getByRole("button", { name: "거절 확인" }).click();
  await expect.poll(async () => (await prisma.club.findUniqueOrThrow({ where: { id: rejectId } })).status).toBe("REJECTED");
  await prisma.clubApplicationAttempt.deleteMany();
});

test("같은 날 중복 체크인과 혜택 재사용을 막고 동시 혜택 요청은 한 건만 남긴다", async ({ page, browser }) => {
  await enableDailyBenefitsForTest(prisma);
  const suffix = String(Date.now()).slice(-6);
  const phones = [`01075${suffix}`, `01076${suffix}`, `01077${suffix}`, `01078${suffix}`, `01079${suffix}`];
  const users: { id: string }[] = [];
  for (const [index, phone] of phones.entries()) {
    users.push(await prisma.user.create({ data: { phone, name: `회귀${index}`, nickname: `회귀${index}`, phoneVerifiedAt: new Date() } }));
  }
  const club = await prisma.club.create({
    data: {
      name: `회귀혜택${suffix}`,
      description: "",
      representativeName: "회귀",
      contactInfo: phones[0]!,
      primaryDays: "토",
      regularMeeting: "토 19:00",
      status: "ACTIVE",
      approvedAt: new Date(),
    },
  });
  for (const [index, user] of users.entries()) {
    await prisma.clubMember.create({ data: { clubId: club.id, userId: user.id, role: index === 0 ? "LEADER" : "MEMBER", status: "ACTIVE", source: "ADMIN" } });
  }
  const item = await prisma.inventoryItem.create({
    data: {
      name: `회귀음료${suffix}`,
      category: "DRINK",
      unitCost: 700,
      quantityOnHand: 5,
      isFreeItem: true,
      benefitType: { create: { name: `회귀음료${suffix}`, category: "DRINK" } },
    },
  });
  await loginMember(page, phones[0]!);
  await page.goto("/checkin?t=gaja-demo-qr-token");
  await page.getByRole("button", { name: "방문 체크인" }).click();
  await expect(page).toHaveURL(/\/checkin\/done|\/benefits/);
  await page.goto("/checkin?t=gaja-demo-qr-token");
  await expect(page.getByTestId("duplicate-checkin")).toContainText("오늘 이미 체크인하셨어요");
  expect(await prisma.checkIn.count({ where: { userId: users[0]!.id, kstDate: kstDateString() } })).toBe(1);

  await page.goto("/benefits");
  await page.getByRole("radio", { name: new RegExp(item.name) }).check();
  await page.getByRole("button", { name: "혜택 사용" }).click();
  await expect(page.getByTestId("benefit-done")).toBeVisible();
  await page.goto("/benefits");
  await expect(page.getByTestId("benefit-done")).toBeVisible();
  expect(await prisma.benefitClaim.count({ where: { userId: users[0]!.id } })).toBe(1);

  const second = await browser.newPage();
  await loginMember(second, phones[1]!);
  await second.goto("/checkin?t=gaja-demo-qr-token");
  await second.getByRole("button", { name: "방문 체크인" }).click();
  await expect(second).toHaveURL(/\/checkin\/done|\/benefits/);
  await second.goto("/benefits");
  const third = await browser.newPage();
  await loginMember(third, phones[1]!);
  await third.goto("/benefits");
  await second.getByRole("radio", { name: new RegExp(item.name) }).check();
  await third.getByRole("radio", { name: new RegExp(item.name) }).check();
  await Promise.all([
    second.getByRole("button", { name: "혜택 사용" }).click(),
    third.getByRole("button", { name: "혜택 사용" }).click(),
  ]);
  await expect.poll(async () => prisma.benefitClaim.count({ where: { userId: users[1]!.id } })).toBe(1);
  await second.close();
  await third.close();
});
