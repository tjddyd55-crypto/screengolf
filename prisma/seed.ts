import { hash } from "bcryptjs";
import { Prisma, PrismaClient, type BenefitCategory, type ClubStatus } from "@prisma/client";
import { seal, sha256 } from "../src/lib/crypto";
import { atKst } from "../src/lib/kst";
import { defaultSettings } from "../src/lib/app-settings";
import { startupDemoSeedAllowed } from "../scripts/demo-seed-policy.mjs";
import { isDemoEnvironmentAllowed } from "../src/lib/app-env";
import { DEMO_CLUBS, DEMO_PHONES, DEMO_QR_TOKEN } from "./demo-catalog";
import { clearDemoData } from "./reset-demo";

const prisma = new PrismaClient();
let db: Prisma.TransactionClient = prisma as unknown as Prisma.TransactionClient;
const STORE_ID = defaultSettings.storeId;
const SEED_LOCK_TIMEOUT_MS = 120_000;
const SEED_LOCK_WAIT_MS = 20_000;

type MemberSeed = { phone: string; name: string; nickname: string; role: "LEADER" | "STAFF" | "MEMBER"; status?: "ACTIVE" | "SUSPENDED" };

function refuseProduction(): void {
  if (!isDemoEnvironmentAllowed(process.env)) {
    throw new Error("데모 시드는 staging, development, test에서만 실행합니다.");
  }
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 16) {
    throw new Error("시드 전에 AUTH_SECRET을 설정해 주세요.");
  }
}

async function ensureSettings(): Promise<void> {
  const value = { ...defaultSettings, adminBootstrapCompleted: false };
  await db.appSetting.upsert({
    where: { key: "app" },
    create: { key: "app", value },
    update: {},
  });
}

async function createUser(member: MemberSeed, userStatus: "ACTIVE" | "SUSPENDED" = "ACTIVE") {
  return db.user.create({
    data: {
      phone: member.phone,
      name: member.name,
      nickname: member.nickname,
      status: userStatus,
      isDemo: true,
    },
  });
}

async function createClub(input: {
  name: string;
  status: ClubStatus;
  description: string;
  representativeName: string;
  members: MemberSeed[];
  suspendedPhones?: string[];
}) {
  const club = await db.club.create({
    data: {
      name: input.name,
      description: input.description,
      representativeName: input.representativeName,
      contactInfo: "매장 카운터",
      primaryDays: "화, 목",
      regularMeeting: "목요일 20:00",
      status: input.status,
      isDemo: true,
      approvedAt: input.status === "ACTIVE" ? atKst(2026, 9, 1, 10) : null,
    },
  });
  for (const [index, member] of input.members.entries()) {
    const user = await createUser(member, input.suspendedPhones?.includes(member.phone) ? "SUSPENDED" : "ACTIVE");
    await db.clubMember.create({
      data: {
        clubId: club.id,
        userId: user.id,
        role: member.role,
        status: member.status ?? "ACTIVE",
        source: index === 0 ? "APPLICATION" : "ADMIN",
        joinedAt: new Date(atKst(2026, 9, 1, 10).getTime() + index * 60_000),
      },
    });
  }
  return club;
}

function hangangMembers(): MemberSeed[] {
  return [
    { phone: DEMO_PHONES.hangangLeader, name: "김민수", nickname: "민수", role: "LEADER" },
    { phone: DEMO_PHONES.checkInMember, name: "이서연", nickname: "서연", role: "MEMBER" },
    { phone: "01011110003", name: "박준호", nickname: "준호", role: "STAFF" },
    { phone: "01011110004", name: "최하늘", nickname: "하늘", role: "MEMBER" },
    { phone: "01011110005", name: "정다은", nickname: "다은", role: "MEMBER" },
    { phone: "01011110006", name: "한지우", nickname: "지우", role: "MEMBER" },
    { phone: DEMO_PHONES.hangangSuspended, name: "오정지", nickname: "정지", role: "MEMBER", status: "SUSPENDED" },
  ];
}

async function addPendingMember(clubId: string): Promise<void> {
  const user = await createUser({ phone: DEMO_PHONES.hangangPending, name: "배대기", nickname: "대기", role: "MEMBER" });
  await db.clubJoinRequest.create({
    data: { clubId, userId: user.id, status: "PENDING", message: "가입을 신청합니다." },
  });
}

async function addSecondClub(userPhone: string, clubId: string): Promise<void> {
  const user = await db.user.findUnique({ where: { phone: userPhone } });
  if (!user) throw new Error("교차 소속 회원을 찾지 못했습니다.");
  await db.clubMember.create({
    data: { clubId, userId: user.id, role: "MEMBER", status: "ACTIVE", source: "ADMIN", joinedAt: atKst(2026, 9, 2, 10) },
  });
}

async function seedVisits(clubId: string, phones: string[]): Promise<void> {
  const visits = [
    { phone: phones[0], at: atKst(2026, 10, 22, 19, 10) },
    { phone: phones[1], at: atKst(2026, 10, 23, 20, 5) },
    { phone: phones[0], at: atKst(2026, 10, 24, 15, 0) },
    { phone: phones[1], at: atKst(2026, 10, 25, 11, 30) },
  ];
  for (const visit of visits) {
    const user = await db.user.findUnique({ where: { phone: visit.phone } });
    if (!user) continue;
    const kstDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(visit.at);
    await db.checkIn.create({
      data: { userId: user.id, clubId, storeId: STORE_ID, kstDate, checkedInAt: visit.at },
    });
  }
}

async function seedBenefits(drinkId: string, snackId: string): Promise<void> {
  const drink = await db.benefitType.findUnique({ where: { inventoryItemId: drinkId } });
  const snack = await db.benefitType.findUnique({ where: { inventoryItemId: snackId } });
  const claims = [
    { phone: DEMO_PHONES.hangangLeader, type: drink, name: "생수", category: "DRINK" as const, at: atKst(2026, 10, 22, 19, 20) },
    { phone: DEMO_PHONES.checkInMember, type: snack, name: "초코과자", category: "SNACK" as const, at: atKst(2026, 10, 23, 20, 15) },
  ];
  for (const claim of claims) {
    if (!claim.type) continue;
    const user = await db.user.findUnique({ where: { phone: claim.phone } });
    if (!user) continue;
    const kstDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(claim.at);
    await db.benefitClaim.create({
      data: {
        userId: user.id,
        storeId: STORE_ID,
        kstDate,
        benefitTypeId: claim.type.id,
        itemName: claim.name,
        category: claim.category,
        unitCost: claim.category === "DRINK" ? 800 : 500,
        claimedAt: claim.at,
      },
    });
  }
}

async function createItem(name: string, category: BenefitCategory, quantity: number, unitCost: number) {
  const item = await db.inventoryItem.create({
    data: { name, category, quantityOnHand: quantity, unitCost, isFreeItem: true, isDemo: true },
  });
  await db.benefitType.create({ data: { name, category, inventoryItemId: item.id } });
  await db.inventoryMovement.create({
    data: { itemId: item.id, type: "INITIAL", quantityDelta: quantity, quantityAfter: quantity, note: "데모 초기 수량" },
  });
  return item;
}

async function seedTournament(clubId: string): Promise<void> {
  const tournament = await db.tournament.create({
    data: {
      name: "10월 정기 스트로크",
      clubId,
      eventDate: atKst(2026, 10, 18, 14),
      format: "스트로크",
      tieBreak: "SHARED_RANK_SKIP",
      awardInfo: "1위 상품권",
      status: "COMPLETED",
      isDemo: true,
    },
  });
  const scores = [
    ["김민수", 72],
    ["이서연", 75],
    ["박준호", 75],
    ["최하늘", 80],
  ] as const;
  for (const [displayName, score] of scores) {
    const participant = await db.tournamentParticipant.create({
      data: { tournamentId: tournament.id, displayName },
    });
    const rank = score === 72 ? 1 : score === 75 ? 2 : 4;
    await db.tournamentResult.create({
      data: { tournamentId: tournament.id, participantId: participant.id, score, rank },
    });
  }
}

async function seedQr(): Promise<void> {
  const token = process.env.SEED_DEMO_QR_TOKEN?.trim() || DEMO_QR_TOKEN;
  await db.qrCode.create({
    data: {
      storeId: STORE_ID,
      label: "매장 고정 QR",
      tokenHash: sha256(token),
      tokenSeal: seal(token),
      isActive: true,
      isDemo: true,
    },
  });
}

async function seedAdmin(): Promise<void> {
  const username = process.env.DEMO_ADMIN_USERNAME?.trim();
  const password = process.env.DEMO_ADMIN_PASSWORD ?? "";
  if (!username || !password) return;
  await db.adminUser.create({
    data: { username, passwordHash: await hash(password, 12), name: "데모 관리자" },
  });
  const current = await db.appSetting.findUnique({ where: { key: "app" } });
  const value = { ...(current?.value as object), adminBootstrapCompleted: true };
  await db.appSetting.update({ where: { key: "app" }, data: { value } });
}

async function seedContent(clubId: string): Promise<void> {
  await db.announcement.create({
    data: {
      title: "테스트 운영 안내",
      body: "지금은 실제 공개 전 테스트 운영입니다. 매장 QR로 체크인한 뒤 음료 또는 과자 중 하나를 직접 가져가 주세요.",
      scope: "GLOBAL",
      status: "PUBLISHED",
      publishedAt: atKst(2026, 10, 20, 9),
      isDemo: true,
    },
  });
  await db.announcement.create({
    data: {
      title: "목요 정기 라운딩",
      body: "이번 목요일 20시에 모입니다.",
      scope: "CLUB",
      clubId,
      status: "PUBLISHED",
      publishedAt: atKst(2026, 10, 21, 9),
      isDemo: true,
    },
  });
  await db.clubEvent.create({
    data: { clubId, title: "목요 정기모임", startsAt: atKst(2026, 10, 29, 20), locationNote: "매장 대기석", description: "8시 집결" },
  });
}

async function seedClubs(): Promise<{ hangangId: string; weekendId: string }> {
  const hangang = await createClub({
    name: DEMO_CLUBS.hangang,
    status: "ACTIVE",
    description: "평일 새벽에 모이는 스크린 골프 동호회입니다.",
    representativeName: "김민수",
    members: hangangMembers(),
    suspendedPhones: [DEMO_PHONES.hangangSuspended],
  });
  const weekend = await createClub({
    name: DEMO_CLUBS.weekend,
    status: "ACTIVE",
    description: "주말에 라운딩하는 동호회입니다.",
    representativeName: "윤서준",
    members: [
      { phone: DEMO_PHONES.weekendLeader, name: "윤서준", nickname: "서준", role: "LEADER" },
      { phone: "01022220002", name: "강미래", nickname: "미래", role: "MEMBER" },
      { phone: "01022220003", name: "조현우", nickname: "현우", role: "MEMBER" },
      { phone: "01022220004", name: "신예린", nickname: "예린", role: "MEMBER" },
      { phone: "01022220005", name: "문태양", nickname: "태양", role: "MEMBER" },
    ],
  });
  await createClub({
    name: DEMO_CLUBS.weekday,
    status: "PENDING",
    description: "평일 나인 홀을 연습하는 신규 신청 동호회입니다.",
    representativeName: "임나인",
    members: [
      { phone: DEMO_PHONES.weekdayLeader, name: "임나인", nickname: "나인", role: "LEADER" },
      { phone: "01033330002", name: "백소라", nickname: "소라", role: "MEMBER" },
      { phone: "01033330003", name: "고은별", nickname: "은별", role: "MEMBER" },
    ],
  });
  await createClub({
    name: DEMO_CLUBS.sprout,
    status: "ACTIVE",
    description: "인원이 아직 다섯 명이 되지 않은 동호회입니다.",
    representativeName: "류새싹",
    members: [
      { phone: DEMO_PHONES.sproutLeader, name: "류새싹", nickname: "새싹", role: "LEADER" },
      { phone: "01044440002", name: "남도윤", nickname: "도윤", role: "MEMBER" },
      { phone: "01044440003", name: "서하린", nickname: "하린", role: "MEMBER" },
    ],
  });
  await createClub({
    name: DEMO_CLUBS.lounge,
    status: "SUSPENDED",
    description: "운영이 정지된 동호회입니다.",
    representativeName: "차라운지",
    members: [
      { phone: DEMO_PHONES.loungeLeader, name: "차라운지", nickname: "라운지", role: "LEADER" },
      { phone: "01055550002", name: "피정지", nickname: "피정", role: "MEMBER" },
      { phone: "01055550003", name: "마정지", nickname: "마정", role: "MEMBER" },
      { phone: "01055550004", name: "라정지", nickname: "라정", role: "MEMBER" },
      { phone: "01055550005", name: "가정지", nickname: "가정", role: "MEMBER" },
      { phone: "01055550006", name: "나정지", nickname: "나정", role: "MEMBER" },
    ],
  });
  return { hangangId: hangang.id, weekendId: weekend.id };
}

async function seedActivity(hangangId: string, weekendId: string): Promise<void> {
  await addPendingMember(hangangId);
  await addSecondClub(DEMO_PHONES.checkInMember, weekendId);
  await seedVisits(hangangId, [DEMO_PHONES.hangangLeader, DEMO_PHONES.checkInMember]);
  const drink = await createItem("생수", "DRINK", 20, 800);
  const snack = await createItem("초코과자", "SNACK", 15, 500);
  await seedBenefits(drink.id, snack.id);
  await seedTournament(hangangId);
  await seedContent(hangangId);
  await seedQr();
  await seedAdmin();
}

async function insertDemo(client: Prisma.TransactionClient): Promise<void> {
  db = client;
  await ensureSettings();
  const clubs = await seedClubs();
  await seedActivity(clubs.hangangId, clubs.weekendId);
}

async function replaceDemo(): Promise<void> {
  refuseProduction();
  await clearDemoData(prisma);
  await insertDemo(prisma as unknown as Prisma.TransactionClient);
  console.log("데모 시드를 넣었습니다. 체크인 회원은 오늘 방문 기록이 없습니다.");
}

async function seedWhenEmpty(): Promise<void> {
  if (!startupDemoSeedAllowed(process.env)) {
    console.log("데모 시드를 실행하지 않습니다. RUN_DEMO_SEED=1 이고 APP_ENV가 비어 있지 않으며 production이 아닐 때만 실행합니다.");
    return;
  }
  refuseProduction();
  const outcome = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gaja-demo-seed')::bigint)`;
      const demoUsers = await tx.user.count({ where: { isDemo: true } });
      const demoClubs = await tx.club.count({ where: { isDemo: true } });
      if (demoUsers > 0 || demoClubs > 0) return "skipped" as const;
      await insertDemo(tx);
      return "seeded" as const;
    },
    { maxWait: SEED_LOCK_WAIT_MS, timeout: SEED_LOCK_TIMEOUT_MS },
  );
  if (outcome === "skipped") {
    console.log("데모 시드를 건너뜁니다. 이미 데모 데이터가 있습니다.");
    return;
  }
  console.log("데모 시드를 넣었습니다. 체크인 회원은 오늘 방문 기록이 없습니다.");
}

function publicError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "알 수 없는 오류";
  return raw.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

const seedIfEmpty = process.argv.includes("--if-empty");
const run = seedIfEmpty ? seedWhenEmpty : replaceDemo;

run()
  .catch((error: unknown) => {
    console.error(publicError(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
