import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { expect, test, type APIRequestContext } from "@playwright/test";

function loadEnvFile(): void {
  const text = readFileSync(".env", "utf8");
  for (const line of text.split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2];
  }
}

loadEnvFile();
const prisma = new PrismaClient();
const TEST_CODE = "135790";
const SECRET_NAME = "이서연";

const ADMIN_PATHS = [
  "/admin",
  "/admin/members",
  "/admin/clubs",
  "/admin/audit",
  "/admin/checkins",
  "/admin/stats",
  "/admin/benefits",
  "/admin/performance",
  "/admin/rewards",
  "/admin/displays",
  "/admin/inventory",
  "/admin/announcements",
  "/admin/qr",
  "/admin/settings",
  "/admin/tournaments",
];

async function resetSms(): Promise<void> {
  await prisma.phoneVerification.deleteMany();
  await prisma.verificationGuard.deleteMany();
}

async function expectBlocked(api: APIRequestContext, path: string, loginPath: string): Promise<void> {
  const response = await api.get(path, { maxRedirects: 0 });
  expect([302, 303, 307, 401, 403]).toContain(response.status());
  const location = response.headers().location ?? "";
  expect(location).toContain(loginPath);
  const body = await response.text();
  expect(body).not.toContain(SECRET_NAME);
  expect(body).not.toContain("010-****");
  expect(body).not.toContain("01011110002");
  expect(body.length).toBeLessThan(2000);
}

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("로그인하지 않은 요청과 회원 쿠키는 관리자 화면의 데이터를 받지 못한다", async ({ request: anonymous, page }) => {
  const club = await prisma.club.findFirst({ where: { status: "ACTIVE" }, select: { id: true } });
  const member = await prisma.user.findFirst({ where: { phone: "01011110002" }, select: { id: true, name: true } });
  expect(club?.id).toBeTruthy();
  expect(member?.name).toBe(SECRET_NAME);
  const paths = [...ADMIN_PATHS, `/admin/clubs/${club!.id}`, `/admin/members/${member!.id}`, "/leader/members", "/dashboard", `/clubs/${club!.id}`];

  for (const path of paths) {
    const loginPath = path.startsWith("/admin") ? "/admin/login" : "/login";
    await expectBlocked(anonymous, path, loginPath);
  }

  const setup = await anonymous.get("/admin/setup", { maxRedirects: 0 });
  expect(setup.status()).toBe(200);
  const setupBody = await setup.text();
  expect(setupBody).not.toContain(SECRET_NAME);
  expect(setupBody).toContain("초기화가 이미 끝났습니다");

  await resetSms();
  await page.goto("/login");
  await page.getByTestId("login-phone").fill("01011110002");
  await page.getByRole("button", { name: "인증번호 받기" }).click();
  await page.getByTestId("login-code").fill(TEST_CODE);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  for (const path of [...ADMIN_PATHS, `/admin/clubs/${club!.id}`, `/admin/members/${member!.id}`]) {
    await expectBlocked(page.request, path, "/admin/login");
  }
});
