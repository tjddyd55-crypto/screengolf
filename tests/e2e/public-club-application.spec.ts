import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { test, expect, type Page } from "@playwright/test";

for (const line of readFileSync(".env", "utf8").split("\n")) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
}
const prisma = new PrismaClient();
const code = "135790";

async function signup(page: Page, phone: string, name: string) {
  await prisma.phoneVerification.deleteMany();
  await prisma.verificationGuard.deleteMany();
  await page.goto("/join");
  await page.getByTestId("join-phone").fill(phone);
  await page.getByRole("button", { name: "인증번호 받기" }).click();
  await page.getByTestId("join-code").fill(code);
  await page.getByRole("button", { name: "인증하기" }).click();
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="nickname"]').fill(name);
  await page.locator('input[name="agreeTerms"]').check();
  await page.locator('input[name="agreePrivacy"]').check();
  await page.getByRole("button", { name: "가입 완료" }).click();
}
async function layout(page: Page) {
  for (const width of [360, 390, 430, 1366]) {
    await page.setViewportSize({ width, height: 850 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `가로 넘침: ${width}px, ${page.url()}` }).toBeLessThanOrEqual(1);
    const badControls = await page.locator('button:visible, input:not([type="hidden"]):visible, summary:visible').evaluateAll((elements) => elements.filter((el) => el.getBoundingClientRect().height < 44 || parseFloat(getComputedStyle(el).fontSize) < 14).length);
    expect(badControls).toBe(0);
  }
}

test.afterAll(async () => { await prisma.$disconnect(); });

test("비회원 신청 → 관리자 승인·연락처 감사 열람 → 같은 번호 인증 가입 → 회장·초대, 다른 번호는 미연결", async ({ page, browser }) => {
  const suffix = String(Date.now()).slice(-6);
  const phone = `01081${suffix}`;
  const otherPhone = `01082${suffix}`;
  const name = `비회원모임${suffix}`;
  await prisma.clubApplicationAttempt.deleteMany();
  await page.goto("/");
  await page.getByTestId("home-apply").click();
  await expect(page).toHaveURL(/\/clubs\/apply$/);
  await expect(page.locator('input[name="representativeName"]')).toHaveValue("");
  await expect(page.locator('input[name="contactPhone"]')).toHaveValue("");
  await layout(page);
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="representativeName"]').fill("공개운영진");
  await page.locator('input[name="contactPhone"]').fill(phone);
  await page.getByText("추가 정보", { exact: true }).click();
  await page.locator('textarea[name="description"]').fill("로그인 없이 신청한 동호회");
  await layout(page);
  await page.getByRole("button", { name: "동호회 신청하기" }).click();
  await expect(page.getByTestId("apply-done")).toContainText("동호회 신청이 접수되었습니다. 관리자 확인 후 등록이 진행됩니다.");
  await expect(page.getByTestId("apply-done")).toContainText("신청하신 번호로 회원가입");
  const club = await prisma.club.findFirstOrThrow({ where: { name } });
  expect(await prisma.clubMember.count({ where: { clubId: club.id } })).toBe(0);
  await page.goto("/leader/invites");
  await expect(page).toHaveURL(/\/login/);

  const adminContext = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const admin = await adminContext.newPage();
  await admin.goto("/admin/login");
  await admin.locator('input[name="username"]').fill("demoadmin");
  await admin.locator('input[name="password"]').fill("DemoAdmin1234");
  await admin.getByRole("button", { name: "로그인" }).click();
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto("/admin/clubs?view=new");
  await expect(admin.getByText(name)).toBeVisible();
  await admin.goto(`/admin/clubs/${club.id}`);
  await expect(admin.getByTestId("admin-club-phone")).toContainText("****");
  expect(await admin.content()).not.toContain(phone);
  await admin.getByRole("button", { name: "전화번호 보기", exact: true }).click();
  await expect(admin.getByTestId("admin-club-phone")).toContainText(phone.replace(/^(\d{3})(\d{4})(\d{4})$/, "$1-$2-$3"));
  const audit = await prisma.adminAuditLog.findFirstOrThrow({ where: { action: "REVEAL_PHONE", entityId: club.id } });
  expect(JSON.stringify(audit)).not.toContain(phone);
  await admin.goto("/admin/clubs?view=new");
  expect(await admin.content()).not.toContain(phone);
  await admin.goto(`/admin/clubs/${club.id}?decision=approve`);
  await admin.getByRole("button", { name: "승인 확인" }).click();
  await expect(admin.getByText("신청을 승인했습니다")).toBeVisible();
  await expect(admin.getByTestId("approval-message")).toContainText("문자는 자동으로 발송하지 않습니다");
  await layout(admin);
  await admin.getByRole("button", { name: "안내 문구 복사" }).click();
  await expect(admin.getByRole("status")).toContainText("복사했습니다");
  const copied = await admin.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("승인되었습니다. 신청하신 번호로 회원가입 후 이용하세요.");
  expect(copied).toContain("/join");
  expect(copied).not.toContain(phone);

  await signup(page, otherPhone, "다른번호회원");
  await expect(page).toHaveURL(/\/join\/done/);
  await page.goto("/leader/invites");
  await expect(page).toHaveURL(/\/(dashboard|clubs\/current)/);
  const wrong = await prisma.user.findUniqueOrThrow({ where: { phone: otherPhone } });
  expect(await prisma.clubMember.count({ where: { userId: wrong.id, role: "LEADER" } })).toBe(0);
  await page.goto("/mypage");
  await page.getByRole("button", { name: "로그아웃" }).click();

  await signup(page, phone, "새운영회원");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByTestId("application-status")).toContainText(name);
  await page.goto("/leader/invites");
  await expect(page.getByRole("button", { name: "링크 발급" })).toBeVisible();
  await page.getByRole("button", { name: "링크 발급" }).click();
  await expect(page.getByText(/\/invite\//).first()).toBeVisible();
  await layout(page);
  const owner = await prisma.user.findUniqueOrThrow({ where: { phone } });
  expect(await prisma.clubApplicationClaim.findUnique({ where: { clubId: club.id } })).toMatchObject({ userId: owner.id });
  expect(await prisma.clubMember.count({ where: { clubId: club.id, role: "LEADER" } })).toBe(1);
  await page.goto("/checkin?t=gaja-demo-qr-token");
  await page.getByRole("button", { name: "방문 체크인", exact: true }).click();
  await expect(page).toHaveURL(/\/checkin\/done|\/benefits/);
  await page.goto("/benefits");
  await expect(page.getByText("최소 인원")).toBeVisible();
  await adminContext.close();
});
