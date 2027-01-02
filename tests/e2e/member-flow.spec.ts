import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { enableDailyBenefitsForTest } from "./benefit-settings";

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
const QR_TOKEN = "gaja-demo-qr-token";
const SHOTS = "test-results/screenshots";

const VIEWPORTS = [
  { name: "pc", width: 1280, height: 800 },
  { name: "wide", width: 1366, height: 800 },
  { name: "android", width: 360, height: 800 },
  { name: "iphone", width: 390, height: 844 },
  { name: "w430", width: 430, height: 800 },
] as const;

async function shot(page: Page, name: string): Promise<void> {
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function noHorizontalOverflow(page: Page): Promise<void> {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra).toBeLessThanOrEqual(1);
}

async function resetSms(): Promise<void> {
  await prisma.phoneVerification.deleteMany();
  await prisma.verificationGuard.deleteMany();
}

async function login(page: Page, phone: string): Promise<void> {
  await resetSms();
  await page.goto("/login");
  await page.getByTestId("login-phone").fill(phone);
  await page.getByRole("button", { name: "인증번호 받기" }).click();
  await expect(page.getByTestId("login-code")).toBeVisible();
  await page.getByTestId("login-code").fill(TEST_CODE);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function loginAdmin(page: Page): Promise<void> {
  await page.goto("/admin/login");
  await page.locator('input[name="username"]').fill("demoadmin");
  await page.locator('input[name="password"]').fill("DemoAdmin1234");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test("가입, 체크인, 혜택, 관리 화면이 모바일과 PC에서 동작한다", async ({ page }) => {
  await enableDailyBenefitsForTest(prisma);
  await resetSms();
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "일산 가자 24시 스크린 골프" })).toBeVisible();
    await expect(page.getByRole("img", { name: /이용 요금표/ })).toBeVisible();
    await expect(page.getByTestId("ticket-cards")).toContainText("10회 이용권");
    await expect(page.getByTestId("ticket-cards")).toContainText("심야 무제한 이용권");
    await expect(page.getByTestId("ticket-cards")).toContainText("120,000원");
    await expect(page.getByTestId("ticket-cards")).toContainText("1회당 12,000원");
    await expect(page.getByTestId("ticket-cards")).toContainText("23:00 ~ 06:00");
    await expect(page.getByTestId("benefit-highlight")).toContainText("동호회 회원 방문 시 음료 또는 과자 1개 무료");
    await expect(page.getByText("냉장고")).toHaveCount(0);
    await expect(page.getByText("무인 매장")).toHaveCount(0);
    await expect(page.getByText("함께 온")).toHaveCount(0);
    await expect(page.getByTestId("home-login")).toContainText("로그인");
    await expect(page.getByTestId("home-login")).toContainText("이미 가입한 회원");
    await expect(page.getByTestId("home-join")).toContainText("동호회 가입");
    await expect(page.getByTestId("home-join")).toContainText("등록된 동호회에 가입");
    await expect(page.getByTestId("home-apply")).toContainText("동호회 신청");
    await expect(page.getByTestId("home-apply")).toContainText("새로운 동호회 등록 신청");
    await expect(page.getByTestId("home-login")).toHaveAttribute("href", "/login");
    await expect(page.getByTestId("home-join")).toHaveAttribute("href", /\/login\?next=(%2F|\/)clubs(%2F|\/)current/);
    await expect(page.getByTestId("home-apply")).toHaveAttribute("href", "/clubs/apply");
    await noHorizontalOverflow(page);
    await shot(page, `landing-${viewport.name}`);
    await page.goto("/join");
    await expect(page.getByTestId("join-to-login")).toBeVisible();
    await expect(page.getByTestId("join-to-apply")).toContainText("동호회 신청");
    await expect(page.getByTestId("join-to-club")).toContainText("동호회 가입");
    await shot(page, `signup-${viewport.name}`);
    await page.goto("/login");
    await expect(page.getByTestId("login-to-join")).toContainText("동호회 가입");
    await expect(page.getByTestId("login-to-apply")).toContainText("동호회 신청");
    await shot(page, `login-${viewport.name}`);
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const thumb = await page.getByTestId("pricing-image").locator("img").boundingBox();
  await page.getByRole("button", { name: "이용 요금표 크게 보기" }).click();
  const zoomed = await page.getByTestId("pricing-zoom-image").boundingBox();
  expect(zoomed?.width ?? 0).toBeGreaterThan(1000);
  expect(zoomed?.width ?? 0).toBeGreaterThan((thumb?.width ?? 0) * 2);
  await noHorizontalOverflow(page);
  await page.getByRole("button", { name: "닫기" }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/signup?next=/clubs/apply");
  await expect(page).toHaveURL(/\/join\?next=/);
  await expect(page.locator('input[name="next"]')).toHaveValue("/clubs/apply");
  await expect(page.getByTestId("join-to-apply")).toBeVisible();
  await page.goto("/");
  await page.getByTestId("home-apply").click();
  await expect(page).toHaveURL(/\/clubs\/apply$/);
  await expect(page.locator('input[name="contactPhone"]')).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/clubs/apply");
  await expect(page).toHaveURL(/\/clubs\/apply$/);
  await page.goto("/join?next=/clubs/apply");
  const phone = `0109${String(Date.now()).slice(-7)}`;
  const appliedClubName = `브라우저신청${String(Date.now()).slice(-6)}`;
  await page.goto("/join");
  await page.getByTestId("join-phone").fill(phone);
  await page.getByRole("button", { name: "인증번호 받기" }).click();
  await expect(page.getByTestId("test-code")).toContainText(TEST_CODE);
  await page.getByTestId("join-code").fill(TEST_CODE);
  await page.getByRole("button", { name: "인증하기" }).click();
  await page.locator('input[name="name"]').fill("테스트회원");
  await page.locator('input[name="nickname"]').fill("테스터");
  await expect(page.locator('select[name="clubId"]')).toHaveCount(0);
  await page.locator('input[name="agreeTerms"]').check();
  await page.locator('input[name="agreePrivacy"]').check();
  for (const width of [360, 390, 430, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    await noHorizontalOverflow(page);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "가입 완료" }).click();
  await expect(page).toHaveURL(/\/join\/done/);
  await expect(page.getByTestId("join-existing-club")).toBeVisible();
  await expect(page.getByTestId("apply-new-club")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "가입이 완료되었습니다" })).toBeVisible();
  await page.getByTestId("join-existing-club").click();
  await expect(page.locator('select[name="clubId"] option', { hasText: "정지라운지" })).toHaveCount(0);
  await expect(page.locator('select[name="clubId"] option', { hasText: "한강새벽" })).toHaveCount(1);
  await page.locator('select[name="clubId"]').selectOption({ label: "한강새벽" });
  await page.getByRole("button", { name: "가입 신청" }).click();
  await expect(page.getByText("가입 신청을 보냈습니다")).toBeVisible();
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await noHorizontalOverflow(page);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await prisma.clubApplicationAttempt.deleteMany();
  await page.goto("/clubs/apply");
  await page.locator('input[name="name"]').fill(appliedClubName);
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await noHorizontalOverflow(page);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "동호회 신청하기" }).click();
  await expect(page.getByTestId("apply-done")).toContainText("동호회 신청이 접수되었습니다.");
  await expect(page.getByTestId("apply-done")).toContainText("관리자 확인 후 등록이 진행됩니다.");
  await page.goto("/dashboard");
  await expect(page.getByTestId("dashboard-status")).toContainText("테스트회원 님");
  await expect(page.getByTestId("dashboard-apply")).toBeVisible();
  await expect(page.getByTestId("application-status")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "초대", exact: true })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name:"회원 메뉴" }).getByRole("link",{name:"동호회",exact:true})).toHaveAttribute("href","/clubs/current");
  await page.goto("/leader");
  await expect(page).toHaveURL(/\/(dashboard|clubs\/current)/);
  await expect(page.getByRole("link", { name: "초대" })).toHaveCount(0);
  await page.goto("/clubs/apply");
  await expect(page.locator('input[name="representativeName"]')).toHaveValue("테스트회원");
  await expect(page.locator('input[name="contactPhone"]')).toHaveValue(phone.replace(/^(\d{3})(\d{4})(\d{4})$/, "$1-$2-$3"));
  await page.goto("/dashboard");
  await page.setViewportSize({ width: 360, height: 800 });
  await noHorizontalOverflow(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await expect(page.getByTestId("dashboard-status")).toContainText("테스트회원 님");

  await page.goto("/mypage");
  await page.getByRole("button", { name: "로그아웃" }).click();
  await login(page, "01011110002");
  await expect(page.getByTestId("dashboard-status")).toContainText("이서연 님");
  await expect(page.getByTestId("dashboard-apply")).toBeVisible();
  await expect(page.getByRole("navigation", { name:"회원 메뉴" }).getByRole("link",{name:"동호회",exact:true})).toHaveAttribute("href","/clubs/current");
  await page.goto("/");
  await expect(page.getByTestId("home-login")).toContainText("내 화면");
  await expect(page.getByTestId("home-join")).toHaveAttribute("href", "/clubs/current");
  await expect(page.getByTestId("home-apply")).toHaveAttribute("href", "/clubs/apply");
  await page.setViewportSize({ width: 360, height: 800 });
  await noHorizontalOverflow(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/mypage");
  await page.getByRole("button", { name: "로그아웃" }).click();
  await resetSms();
  await page.goto("/login?next=/clubs/apply");
  await page.getByTestId("login-phone").fill("01011110002");
  await page.getByRole("button", { name: "인증번호 받기" }).click();
  await page.getByTestId("login-code").fill(TEST_CODE);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/clubs\/apply/);
  await expect(page.getByRole("heading", { name: "새로운 동호회 신청하기" })).toBeVisible();
  await page.goto("/dashboard");
  const appliedClub = await prisma.club.findFirst({ where: { name: appliedClubName } });
  expect(appliedClub).toBeTruthy();
  await page.goto(`/clubs/${appliedClub!.id}`);
  await expect(page.getByText("다른 동호회의 신청은 볼 수 없습니다")).toBeVisible();
  await expect(page.getByText(phone)).toHaveCount(0);
  const deniedCsv = await page.request.get("/api/admin/stats.csv");
  expect(deniedCsv.status()).toBe(401);
  await page.goto("/dashboard");
  await expect(page.getByTestId("dashboard-status")).toContainText("이서연 님");
  await shot(page, "dashboard-pc");
  await page.getByRole("link", { name: "동호회", exact: true }).click();
  await expect(page.getByTestId("member-list")).toBeVisible();
  await expect(page.getByTestId("member-list")).not.toContainText("010");
  await shot(page, "club-pc");
  await shot(page, "members-pc");

  await page.goto(`/checkin?t=${QR_TOKEN}`);
  await expect(page.getByRole("heading", { name: "방문 체크인" })).toBeVisible();
  const checkInButton = page.getByRole("button", { name: "방문 체크인" });
  if (await checkInButton.count()) {
    await checkInButton.click();
    await expect(page).toHaveURL(/\/checkin\/done|\/benefits/);
  }
  await page.goto("/benefits");
  await expect(page.getByRole("heading", { name: "오늘의 무료 혜택" })).toBeVisible();
  if (!(await page.getByTestId("benefit-done").isVisible())) {
    await page.locator('input[name="itemId"]').first().check();
    await page.getByRole("button", { name: "혜택 사용" }).click();
  }
  await expect(page.getByTestId("benefit-done")).toBeVisible();
  await shot(page, "benefits-pc");
  await page.goto(`/checkin?t=${QR_TOKEN}`);
  await expect(page.getByTestId("duplicate-checkin")).toBeVisible();
  await shot(page, "checkin-pc");

  await page.goto("/dashboard");
  await page.locator('select[name="clubId"]').selectOption({ label: "주말필드" });
  await page.getByRole("button", { name: "전환" }).click();
  await page.goto("/benefits");
  await expect(page.getByTestId("benefit-done")).toBeVisible();

  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "이용 내역" })).toBeVisible();
  await shot(page, "history-pc");
  await page.goto("/mypage");
  await page.getByRole("button", { name: "로그아웃" }).click();

  await login(page, "01044440001");
  await page.goto(`/checkin?t=${QR_TOKEN}`);
  const duplicate = page.getByTestId("duplicate-checkin");
  const sproutCheckIn = page.getByRole("button", { name: "방문 체크인" });
  await expect(duplicate.or(sproutCheckIn)).toBeVisible();
  if (await duplicate.isVisible()) {
    await page.goto("/benefits");
  } else {
    await sproutCheckIn.click();
    await expect(page).toHaveURL(/\/checkin\/done|\/benefits/);
    await page.goto("/benefits");
  }
  await expect(page.getByText("최소 인원")).toBeVisible();
  await page.goto("/mypage");
  await page.getByRole("button", { name: "로그아웃" }).click();

  await login(page, "01033330001");
  await page.getByRole("link", { name: "동호회", exact: true }).click();
  await expect(page.getByText("관리자 승인이 끝난 동호회만")).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/mypage");
  await page.getByRole("button", { name: "로그아웃" }).click();

  await login(page, "01011110001");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/leader");
  await noHorizontalOverflow(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/leader");
  await shot(page, "leader-pc");
  await page.goto("/leader/tournaments");
  await page.getByRole("link", { name: "10월 정기 스트로크" }).click();
  await expect(page.getByTestId("standings")).toContainText("1위");
  await shot(page, "standings-pc");
  await page.goto("/mypage");
  await page.getByRole("button", { name: "로그아웃" }).click();

  await loginAdmin(page);
  await shot(page, "admin-dashboard-pc");
  await page.goto("/admin/clubs?view=new");
  await expect(page.getByText(appliedClubName)).toBeVisible();
  await page.goto(`/admin/clubs/${appliedClub!.id}`);
  await expect(page.getByText(phone)).toHaveCount(0);
  await page.getByRole("link", { name: "승인", exact: true }).click();
  await expect(page.getByRole("link", { name: "취소" })).toBeVisible();
  await page.getByRole("button", { name: "승인 확인" }).click();
  await expect(page.getByText("신청을 승인했습니다")).toBeVisible();
  const held = await prisma.club.create({
    data: {
      name: `보류확인${String(Date.now()).slice(-6)}`,
      description: "",
      representativeName: "보류진",
      contactInfo: "01070000991",
      primaryDays: "",
      regularMeeting: "",
      status: "PENDING",
    },
  });
  await page.goto(`/admin/clubs/${held.id}?decision=hold`);
  await page.getByRole("button", { name: "보류 확인" }).click();
  await expect(page.getByText("신청을 보류했습니다")).toBeVisible();
  const rejected = await prisma.club.create({
    data: {
      name: `거절확인${String(Date.now()).slice(-6)}`,
      description: "",
      representativeName: "거절진",
      contactInfo: "01070000992",
      primaryDays: "",
      regularMeeting: "",
      status: "PENDING",
    },
  });
  await page.goto(`/admin/clubs/${rejected.id}?decision=reject`);
  await page.getByRole("button", { name: "거절 확인" }).click();
  await expect(page.getByText("신청을 거절했습니다")).toBeVisible();
  await login(page, phone);
  await page.goto("/leader/invites");
  await page.getByRole("button", { name: "링크 발급" }).click();
  await expect(page.getByText(/\/invite\//).first()).toBeVisible();
  await page.goto(`/checkin?t=${QR_TOKEN}`);
  const freshCheckIn = page.getByRole("button", { name: "방문 체크인" });
  const freshDuplicate = page.getByTestId("duplicate-checkin");
  await expect(freshDuplicate.or(freshCheckIn)).toBeVisible();
  if (await freshDuplicate.isVisible()) {
    await page.goto("/benefits");
  } else {
    await freshCheckIn.click();
    await expect(page).toHaveURL(/\/checkin\/done|\/benefits/);
    await page.goto("/benefits");
  }
  await expect(page.getByText("최소 인원")).toBeVisible();
  await page.goto("/mypage");
  await page.getByRole("button", { name: "로그아웃" }).click();
  await page.goto("/admin");
  await page.goto("/admin/clubs");
  await expect(page.locator("h1", { hasText: "동호회 관리" })).toBeVisible();
  await shot(page, "admin-clubs-pc");
  await page.goto(`/admin/app-members?q=${encodeURIComponent("남도윤")}`);
  await shot(page, "admin-members-pc");
  await expect(page.getByRole("link", { name: /도윤/ })).toBeVisible();
  await page.getByRole("link", { name: /도윤/ }).click();
  await expect(page.getByTestId("admin-phone")).toContainText("****");
  await expect(page.getByTestId("admin-phone")).not.toContainText("01044440003");
  await page.locator('select[name="status"]').selectOption("SUSPENDED");
  await page.getByRole("button", { name: "상태 저장" }).click();
  await expect(page.getByText("회원을 정지했습니다")).toBeVisible();
  await page.reload();
  await expect(page.getByText("상태 정지")).toBeVisible();
  await page.locator('select[name="status"]').selectOption("ACTIVE");
  await page.getByRole("button", { name: "상태 저장" }).click();

  await page.goto("/admin/benefits");
  await page.goto("/admin/inventory");
  await shot(page, "admin-benefits-inventory-pc");
  const before = await page.getByText(/예상 잔량/).first().innerText();
  await page.locator('input[name="delta"]').first().fill("1");
  await page.getByRole("button", { name: "수량 반영" }).first().click();
  await expect(page.getByText(/재고가 \d+개로 변경되었습니다/)).toBeVisible();
  await page.reload();
  const after = await page.getByText(/예상 잔량/).first().innerText();
  expect(after).not.toBe(before);
  await page.getByRole("link", { name: "이동 내역" }).first().click();
  await expect(page.getByTestId("movement-list")).toContainText("입고");
  await expect(page.getByTestId("movement-list")).not.toContainText("INBOUND");
  await expect(page.getByTestId("movement-list")).not.toContainText("BENEFIT_CLAIM");

  await page.goto("/admin/qr");
  await shot(page, "admin-qr-pc");
  const pngHref = await page.locator('a[href*="/png"]').first().getAttribute("href");
  const pdfHref = await page.locator('a[href*="/pdf"]').first().getAttribute("href");
  expect(pngHref).toBeTruthy();
  expect(pdfHref).toBeTruthy();
  const png = await page.request.get(pngHref!);
  const pdf = await page.request.get(pdfHref!);
  expect(png.headers()["content-type"]).toContain("image/png");
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await png.body()).byteLength).toBeGreaterThan(500);
  expect((await pdf.body()).byteLength).toBeGreaterThan(500);

  await page.goto("/admin/stats");
  await expect(page.getByText("평일 18~23시")).toBeVisible();
  await shot(page, "admin-stats-pc");
  const csv = await page.request.get("/api/admin/stats.csv?preset=month");
  expect(csv.ok()).toBeTruthy();
  expect(await csv.text()).toContain("체크인 횟수");

  const adminPaths = [
    "/admin",
    "/admin/clubs",
    "/admin/app-members",
    "/admin/checkins",
    "/admin/benefits",
    "/admin/inventory",
    "/admin/announcements",
    "/admin/tournaments",
    "/admin/qr",
    "/admin/stats",
    "/admin/audit",
    "/admin/settings",
  ];
  for (const width of [360, 390, 430, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of adminPaths) {
      await page.goto(path);
      await expect(page.locator("h1").first()).toBeVisible();
      await noHorizontalOverflow(page);
      if (width === 360 && path === "/admin/app-members") await shot(page, "admin-members-360");
      if (width === 390 && path === "/admin/clubs") await shot(page, "admin-clubs-390");
    }
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/dashboard");
  await page.goto("/login");
  await login(page, "01011110002");
  await expect(page.getByTestId("dashboard-status")).toContainText("이서연 님");
  await noHorizontalOverflow(page);
  await shot(page, "dashboard-android");
  await page.goto(`/checkin?t=${QR_TOKEN}`);
  await expect(page.getByRole("heading", { name: "방문 체크인" })).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, "checkin-android");
  await page.goto("/benefits");
  await expect(page.getByRole("heading", { name: "오늘의 무료 혜택" })).toBeVisible();
  await shot(page, "benefits-android");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await noHorizontalOverflow(page);
  await shot(page, "dashboard-iphone");
  await page.goto("/admin/stats");
  await page.goto("/admin/login");
  await loginAdmin(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await noHorizontalOverflow(page);
  await shot(page, "admin-dashboard-iphone");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/admin/qr");
  await noHorizontalOverflow(page);
  await shot(page, "admin-qr-android");
});
