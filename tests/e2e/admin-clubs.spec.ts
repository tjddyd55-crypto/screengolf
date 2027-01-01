import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { enableDailyBenefitsForTest } from "./benefit-settings";

for (const line of readFileSync(".env", "utf8").split("\n")) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
}
const prisma = new PrismaClient();
test.afterAll(async () => { await prisma.$disconnect(); });

async function layout(page: Page) {
  for (const width of [360,390,430,1366]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
}
async function signup(page: Page, phone: string, name: string, invite?: string) {
  await prisma.phoneVerification.deleteMany();
  await prisma.verificationGuard.deleteMany();
  await page.goto(invite ?? "/join");
  if (invite) await page.getByRole("link", { name: "가입하고 참여" }).click();
  await page.getByTestId("join-phone").fill(phone);
  await page.getByRole("button", { name: "인증번호 받기" }).click();
  await page.getByTestId("join-code").fill("135790");
  await page.getByRole("button", { name: "인증하기" }).click();
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="nickname"]').fill(name);
  await page.locator('input[name="agreeTerms"]').check();
  await page.locator('input[name="agreePrivacy"]').check();
  await page.getByRole("button", { name: "가입 완료" }).click();
  await expect(page).toHaveURL(invite ? /\/dashboard/ : /\/join\/done/);
}
async function logout(page: Page) { await page.goto("/mypage"); await page.getByRole("button", { name: "로그아웃", exact: true }).click(); await expect(page).toHaveURL(/\/$/); }

test("관리자 직접 등록·수정·검색·회장·초대와 인증 회원 5명 혜택 활성화·비활성화가 기록을 보존한다", async ({ page, browser }) => {
  await enableDailyBenefitsForTest(prisma);
  const username = process.env.ADMIN_CLUBS_E2E_USERNAME ?? "demoadmin";
  const password = process.env.ADMIN_CLUBS_E2E_PASSWORD ?? "DemoAdmin1234";
  if (!username || !password) throw Error("로컬 E2E 관리자 자격 증명을 환경변수로 준비하세요. 실제 운영 비밀번호는 사용하지 마세요.");
  const denied = await page.request.post("/api/admin/clubs", { data: { name: "비허용등록", representativeName: "일반회원" } });
  expect(denied.status()).toBe(401);
  await page.goto("/admin/clubs/new");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const suffix = String(Date.now()).slice(-6);
  const name = `직접등록${suffix}`, updated = `수정동호회${suffix}`, representative = `대표${suffix}`;
  const beforeUsers = await prisma.user.count();
  await page.goto("/admin/clubs");
  await expect(page.locator("table")).toHaveCount(1);
  await layout(page);
  await page.getByRole("link", { name: "+ 동호회 등록", exact: true }).click();
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="representativeName"]').fill(representative);
  await layout(page);
  await page.getByRole("button", { name: "동호회 등록", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/clubs\/[^/?]+\?created=1/);
  const club = await prisma.club.findFirstOrThrow({ where: { name } });
  expect(club.status).toBe("ACTIVE");
  expect(await prisma.user.count()).toBe(beforeUsers);
  expect(await prisma.clubMember.count({ where: { clubId: club.id } })).toBe(0);
  await expect(page.getByTestId("admin-benefit-gate")).toContainText("현재 0명");
  const detail = `/admin/clubs/${club.id}`;
  const edit = page.getByTestId("admin-club-edit");
  await edit.locator("summary").click();
  await edit.locator('input[name="name"]').fill(updated);
  await edit.locator('textarea[name="description"]').fill("관리자 등록과 수정 브라우저 검증");
  await edit.getByRole("button", { name: "동호회 정보 저장" }).click();
  await expect(edit.getByText("동호회 정보를 저장했습니다.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: updated, exact: true })).toBeVisible();
  await page.goto("/admin/clubs");
  await page.getByRole("textbox", { name: "동호회·대표자 검색" }).fill(updated);
  await page.getByRole("combobox", { name: "상태 필터" }).selectOption("ACTIVE");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.getByTestId("admin-club-row")).toHaveCount(1);
  await expect(page.getByTestId("admin-club-row")).toContainText(updated);
  await layout(page);
  await page.getByRole("link", { name: "신규 신청", exact: true }).click();
  await expect(page.getByTestId("admin-club-row")).toHaveCount(0);
  await page.getByRole("link", { name: "전체 동호회", exact: true }).click();
  await expect(page.getByTestId("admin-club-row")).toHaveCount(1);
  await page.getByRole("link", { name: "상세 관리", exact: true }).click();
  await page.getByRole("button", { name: "가입 초대 링크 발급" }).click();
  await expect(page.getByText("초대 링크를 발급했습니다.")).toBeVisible();
  const invite = await page.getByTestId("admin-invitations").locator('a[href*="/invite/"]').first().getAttribute("href");
  expect(invite).toBeTruthy();
  await layout(page);
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const userIds: string[] = [];
  for (let n=0;n<5;n++) {
    const phone = `010${84+n}${suffix}`;
    const memberName = n === 0 ? representative : `가입${n}${suffix}`;
    await signup(memberPage, phone, memberName, n === 0 ? invite! : undefined);
    const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
    userIds.push(user.id);
    const refused = await memberPage.request.post("/api/admin/clubs", { data: { name: "회원의위조등록", representativeName: memberName, adminId: "forged" } });
    expect(refused.status()).toBe(401);
    if (n>0) {
      await page.goto(`${detail}?memberQ=${encodeURIComponent(memberName)}`);
      await page.getByRole("combobox", { name: "추가할 회원", exact: true }).selectOption(user.id);
      await page.getByRole("button", { name: "회원 추가", exact: true }).click();
      await expect(page.getByText("회원을 추가했습니다.")).toBeVisible();
    } else {
      await page.goto(detail);
      const row = page.getByTestId("admin-member-row").filter({ hasText: representative });
      await row.locator("summary").click();
      await row.getByRole("combobox", { name: "회원 역할" }).selectOption("LEADER");
      await row.locator('input[name="confirmLeader"]').check();
      await row.getByRole("button", { name: "역할 저장" }).click();
      await expect(row.getByText("회원 역할을 저장했습니다.")).toBeVisible();
      await expect(row).toContainText("동호회장");
      await memberPage.goto("/leader/invites");
      await expect(memberPage.getByRole("button", { name: "링크 발급" })).toBeVisible();
    }
    await page.goto(detail);
    await expect(page.getByTestId("admin-benefit-gate")).toContainText(n===4 ? "무료 혜택이 열려 있습니다." : `현재 ${n+1}명`);
    await logout(memberPage);
  }
  expect(await prisma.consentRecord.count({ where: { userId: { in: userIds } } })).toBe(5);
  expect(await prisma.clubMember.count({ where: { clubId: club.id, status: "ACTIVE" } })).toBe(5);
  await layout(page);
  // Exercise the newly created club's benefit, not just the gate text.
  await prisma.phoneVerification.deleteMany(); await prisma.verificationGuard.deleteMany();
  await memberPage.goto("/login");
  await memberPage.getByTestId("login-phone").fill(`01084${suffix}`);
  await memberPage.getByRole("button", { name: "인증번호 받기" }).click();
  await memberPage.getByTestId("login-code").fill("135790");
  await memberPage.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(memberPage).toHaveURL(/\/dashboard/);
  await memberPage.goto("/checkin?t=gaja-demo-qr-token");
  await memberPage.getByRole("button", { name: "방문 체크인", exact: true }).click();
  await expect(memberPage).toHaveURL(/\/checkin\/done|\/benefits/);
  await memberPage.goto("/benefits");
  await memberPage.locator('input[name="itemId"]').first().check();
  await memberPage.getByRole("button", { name: "혜택 사용", exact: true }).click();
  await expect(memberPage.getByTestId("benefit-done")).toBeVisible();
  expect(await prisma.checkIn.count({ where: { clubId: club.id } })).toBe(1);
  expect(await prisma.benefitClaim.count({ where: { clubId: club.id } })).toBe(1);
  const preserved = { users: await prisma.user.count(), memberships: await prisma.clubMember.count({ where: { clubId: club.id } }), visits: await prisma.checkIn.count(), claims: await prisma.benefitClaim.count() };
  await page.getByRole("link", { name: "동호회 비활성화", exact: true }).click();
  await page.getByRole("button", { name: "비활성화 확인", exact: true }).click();
  await expect(page).toHaveURL(/deactivated=1/);
  await expect(page.getByTestId("admin-benefit-gate")).not.toContainText("무료 혜택이 열려 있습니다.");
  expect((await prisma.club.findUniqueOrThrow({ where: { id: club.id } })).status).toBe("SUSPENDED");
  expect({ users: await prisma.user.count(), memberships: await prisma.clubMember.count({ where: { clubId: club.id } }), visits: await prisma.checkIn.count(), claims: await prisma.benefitClaim.count() }).toEqual(preserved);
  await memberPage.goto(invite!);
  await expect(memberPage.getByRole("heading", { name: "유효하지 않거나 만료된 초대 링크입니다" })).toBeVisible();
  await page.goto("/admin/clubs?status=SUSPENDED&q=" + encodeURIComponent(updated));
  await expect(page.getByTestId("admin-club-row")).toHaveCount(1);
  await expect(page.getByTestId("admin-club-row")).toContainText("비활성");
  await layout(page);
  await memberContext.close();
});
