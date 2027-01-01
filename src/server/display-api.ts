import "server-only";
import { timingSafeStringEqual } from "@/lib/crypto";
import { displayApiKey } from "@/lib/env";
import { kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { currentRealtimeQr } from "@/server/checkin";
import { rankingForMonth } from "@/server/performance";
import { nextRewardProgress } from "@/server/rewards";

const RATE_WINDOW_MS = 10_000;
const RATE_MAX = 240;
const hits = new Map<string, number[]>();

export function displayCorsHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
  };
}

function serverTimeKst(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}T${pick("hour")}:${pick("minute")}:${pick("second")}+09:00`;
}

export function displayEnvelope<T extends Record<string, unknown>>(body: T) {
  const now = new Date();
  return { ...body, serverTime: serverTimeKst(now), generatedAt: now.toISOString() };
}

export function authorizeDisplay(request: Request): { ok: true } | { ok: false; status: number; message: string } {
  const expected = displayApiKey();
  if (!expected) return { ok: false, status: 503, message: "전광판 연동 키가 설정되지 않았습니다." };
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || !timingSafeStringEqual(token, expected)) return { ok: false, status: 401, message: "인증이 필요합니다." };
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((stamp) => now - stamp < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) return { ok: false, status: 429, message: "요청이 너무 많습니다." };
  recent.push(now);
  hits.set(ip, recent);
  return { ok: true };
}

export function displayError(status: number, message: string) {
  return Response.json(displayEnvelope({ error: message }), { status, headers: displayCorsHeaders() });
}

export async function displayQrPayload(storeId: string) {
  const qr = await currentRealtimeQr();
  return displayEnvelope({
    token: qr.token,
    checkinUrl: qr.checkinUrl,
    expiresAt: qr.expiresAt.toISOString(),
    ttlSeconds: qr.ttlSeconds,
    rotateAt: qr.rotateAt.toISOString(),
    storeId,
  });
}

export async function displayRankingPayload(month: string) {
  const ranked = await rankingForMonth(month);
  const clubs = [];
  for (const club of ranked.filter((row) => row.displayPublic && row.status === "ACTIVE")) {
    const progress = await nextRewardProgress(club.id, club.checkins, month);
    const rate = progress.target > 0 ? Math.min(100, Math.round((club.checkins / progress.target) * 100)) : 0;
    clubs.push({
      rank: club.rank,
      clubKey: club.displayKey,
      name: club.name,
      checkins: club.checkins,
      target: progress.target,
      rate,
      remaining: progress.remaining,
      nextReward: progress.nextReward,
      achievedRewards: progress.achievedRewards,
      badge: progress.achievedRewards.length > 0 ? "달성" : null,
    });
  }
  return displayEnvelope({
    month,
    clubs,
    tieRule: "체크인 횟수가 같으면 같은 순위를 주고 다음 순위는 건너뜁니다.",
    updatedAt: new Date().toISOString(),
  });
}

export async function displayRewardsPayload(month: string) {
  const events = await prisma.rewardEvent.findMany({
    where: { isActive: true, displayPublic: true },
    include: { tiers: { orderBy: { targetCount: "asc" } } },
  });
  const achieved = await prisma.rewardAchievement.findMany({
    where: { periodKey: month, status: { in: ["ACHIEVED", "PENDING_PAYOUT", "PAID"] }, club: { displayPublic: true, isTest: false } },
    include: { club: true, tier: true },
  });
  return displayEnvelope({
    month,
    events: events.map((event) => ({
      eventKey: event.id,
      title: event.title,
      tiers: event.tiers.map((tier) => ({ target: tier.targetCount, rewardName: tier.rewardName, quantity: tier.quantity })),
    })),
    achievedClubs: achieved.map((row) => ({
      clubKey: row.club.displayKey,
      name: row.club.name,
      tierTarget: row.tier.targetCount,
      rewardName: row.tier.rewardName,
    })),
  });
}

export async function displayEventsPayload(after: number) {
  const events = await prisma.displayEvent.findMany({
    where: { id: { gt: after } },
    orderBy: { id: "asc" },
    take: 50,
  });
  const cursor = events.at(-1)?.id ?? after;
  return displayEnvelope({
    cursor,
    events: events.map((event) => ({
      id: event.id,
      type: event.type === "ACHIEVEMENT" ? "achievement" : "checkin",
      clubKey: event.clubKey,
      clubName: event.clubName,
      monthCheckins: event.monthCheckins,
      remainingToNext: event.remainingToNext,
      rewardName: event.rewardName,
      tierTarget: event.tierTarget,
      occurredAt: event.occurredAt.toISOString(),
    })),
  });
}

function heartbeatText(value: string | undefined, max: number): string {
  return (value ?? "").trim().slice(0, max);
}

export async function recordHeartbeat(input: {
  deviceId: string;
  screen?: string;
  mode?: string;
  lastDataAt?: string;
  clientVersion?: string;
  label?: string;
  unit?: string;
  ackedCommandIds?: string[];
}) {
  const deviceId = input.deviceId.trim().slice(0, 80);
  if (!deviceId) throw new Error("deviceId");
  const screen = heartbeatText(input.screen, 40);
  const unit = heartbeatText(input.unit, 40) || (/^display-\d+$/.test(screen) ? screen : "");
  const label = heartbeatText(input.label, 80);
  await prisma.displayDevice.upsert({
    where: { deviceId },
    create: {
      deviceId,
      label,
      unit,
      screen,
      mode: heartbeatText(input.mode, 40),
      lastDataAt: input.lastDataAt ? new Date(input.lastDataAt) : null,
      clientVersion: heartbeatText(input.clientVersion, 40),
      lastContactAt: new Date(),
    },
    update: {
      ...(label ? { label } : {}),
      ...(unit ? { unit } : {}),
      screen,
      mode: heartbeatText(input.mode, 40),
      lastDataAt: input.lastDataAt ? new Date(input.lastDataAt) : undefined,
      clientVersion: heartbeatText(input.clientVersion, 40),
      lastContactAt: new Date(),
    },
  });
  if (input.ackedCommandIds?.length) {
    await prisma.displayCommand.updateMany({
      where: { id: { in: input.ackedCommandIds }, ackedAt: null },
      data: { ackedAt: new Date(), ackedBy: deviceId },
    });
  }
  const commands = await prisma.displayCommand.findMany({
    where: { ackedAt: null, OR: [{ deviceId: null }, { deviceId }] },
    orderBy: { createdAt: "asc" },
    take: 10,
  });
  return displayEnvelope({
    ok: true,
    commands: commands.map((command) => ({ id: command.id, type: command.type === "ROTATE_QR" ? "rotate_qr" : "refresh" })),
  });
}

export function currentMonthParam(value: string | null): string {
  return value && /^\d{4}-\d{2}$/.test(value) ? value : kstMonthKey();
}

const DISPLAY_OFFLINE_MS = 45_000;

export async function listDisplayDeviceStatus() {
  const devices = await prisma.displayDevice.findMany({ orderBy: { lastContactAt: "desc" } });
  const nowMs = Date.now();
  return devices.map((device) => ({
    ...device,
    online: nowMs - device.lastContactAt.getTime() < DISPLAY_OFFLINE_MS,
  }));
}

export async function renameDisplayDevice(deviceId: string, adminLabel: string): Promise<boolean> {
  const id = deviceId.trim();
  const name = adminLabel.trim().slice(0, 80);
  if (!id || name.length < 1) return false;
  const existing = await prisma.displayDevice.findUnique({ where: { deviceId: id } });
  if (!existing) return false;
  await prisma.displayDevice.update({ where: { deviceId: id }, data: { adminLabel: name } });
  return true;
}

const PII_KEYS = ["phone", "memberId", "userId", "name", "nickname"];
export function assertNoPersonalFields(payload: unknown): boolean {
  const text = JSON.stringify(payload);
  return !/"phone"|"memberId"|"userId"|"nickname"/.test(text) && !PII_KEYS.includes("unused");
}
