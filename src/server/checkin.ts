import {adjustPersonal} from "./personal";
import "server-only";
import { randomToken, seal, sha256, unseal } from "@/lib/crypto";
import { appUrl } from "@/lib/env";
import { kstDateString } from "@/lib/kst";
import { isUniqueViolation, prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { issueRealtimeQrToken, isRealtimeQrToken, readRealtimeQrToken } from "@/server/qr-token";
import { getSettings, updateSettings } from "@/server/settings";
import { verifyStorePresence } from "@/server/store-presence";

export async function issueQr(input: { adminId: string; label: string }): Promise<Result<{ id: string; url: string }>> {
  const base = appUrl();
  if (!base) return fail("APP_URL", "체크인 주소를 아직 정하지 못했습니다.");
  const settings = await getSettings();
  const token = randomToken();
  await prisma.qrCode.updateMany({
    where: { storeId: settings.storeId, isActive: true },
    data: { isActive: false, revokedAt: new Date() },
  });
  const row = await prisma.qrCode.create({
    data: {
      storeId: settings.storeId,
      label: input.label.trim() || "매장 고정 QR",
      tokenHash: sha256(token),
      tokenSeal: seal(token),
      isActive: true,
    },
  });
  return ok({ id: row.id, url: checkInUrl(token) });
}

export function checkInUrl(token: string): string {
  return `${appUrl()}/checkin?t=${encodeURIComponent(token)}`;
}

export async function qrUrlById(id: string): Promise<string | null> {
  const row = await prisma.qrCode.findUnique({ where: { id } });
  if (!row) return null;
  const token = unseal(row.tokenSeal);
  if (!token) return null;
  return checkInUrl(token);
}

export async function qrDownloadIssue(id: string): Promise<string | null> {
  const row = await prisma.qrCode.findUnique({ where: { id } });
  if (!row) return "QR을 찾을 수 없습니다.";
  if (!unseal(row.tokenSeal)) {
    return "고정 QR 주소를 복호화하지 못했습니다. AUTH_SECRET이 발급 당시와 같은지 확인해 주세요.";
  }
  if (!appUrl()) return "APP_URL이 없어 체크인 주소를 만들 수 없습니다.";
  return null;
}

export async function findActiveQr(token: string) {
  if (!token) return null;
  const row = await prisma.qrCode.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || !row.isActive || row.revokedAt) return null;
  return row;
}

export async function currentRealtimeQr(now = new Date()) {
  const settings = await getSettings();
  const issued = issueRealtimeQrToken({
    storeId: settings.storeId,
    ttlSeconds: settings.qrTtlSeconds,
    generation: settings.qrGeneration,
    now,
  });
  return {
    token: issued.token,
    checkinUrl: checkInUrl(issued.token),
    expiresAt: issued.expiresAt,
    ttlSeconds: issued.ttlSeconds,
    rotateAt: issued.expiresAt,
    generation: settings.qrGeneration,
    mode: settings.qrMode,
  };
}

export async function rotateRealtimeQr(): Promise<{ generation: number }> {
  const settings = await getSettings();
  const next = await updateSettings({ qrGeneration: settings.qrGeneration + 1 });
  return { generation: next.qrGeneration };
}

export type QrInspection =
  | { ok: true; kind: "REALTIME" | "LEGACY"; qrCodeId: string | null }
  | { ok: false; reason: "MISSING" | "EXPIRED" | "TAMPERED" | "LEGACY_DISABLED" | "REVOKED" };

export async function inspectCheckInQr(token: string, now = new Date()): Promise<QrInspection> {
  if (!token) return { ok: false, reason: "MISSING" };
  const settings = await getSettings();
  if (isRealtimeQrToken(token)) {
    const payload = readRealtimeQrToken(token);
    if (!payload) return { ok: false, reason: "TAMPERED" };
    if (payload.storeId !== settings.storeId) return { ok: false, reason: "TAMPERED" };
    if (payload.gen !== settings.qrGeneration) return { ok: false, reason: "EXPIRED" };
    if (payload.exp * 1000 <= now.getTime()) return { ok: false, reason: "EXPIRED" };
    return { ok: true, kind: "REALTIME", qrCodeId: null };
  }
  if (settings.qrMode === "REALTIME") return { ok: false, reason: "LEGACY_DISABLED" };
  const legacy = await findActiveQr(token);
  if (!legacy) return { ok: false, reason: "REVOKED" };
  return { ok: true, kind: "LEGACY", qrCodeId: legacy.id };
}

export async function performCheckIn(input: {
  userId: string;
  clubId?: string | null;
  qrToken: string;
  ip?: string;
  userAgent?: string;
}): Promise<Result<{ id: string; kstDate: string; clubId: string | null }>> {
  const user = await prisma.user.findUnique({ where: { id: input.userId } });
  if (!user || user.status !== "ACTIVE") return fail("USER", "활성 회원만 체크인할 수 있습니다.");
  const qr = await inspectCheckInQr(input.qrToken);
  if (!qr.ok) {
    if (qr.reason === "EXPIRED") return fail("QR_EXPIRED", "QR이 만료되었습니다. 입구 화면의 새 QR을 다시 스캔해 주세요.");
    if (qr.reason === "LEGACY_DISABLED") return fail("QR", "실시간 QR만 사용할 수 있습니다. 입구 화면의 QR을 스캔해 주세요.");
    return fail("QR", "유효하지 않은 체크인 QR입니다. 입구 화면의 QR을 다시 스캔해 주세요.");
  }
  const presence = await verifyStorePresence({ ip: input.ip ?? "", userAgent: input.userAgent ?? "" });
  if (!presence.ok) return fail("STORE", presence.reason);

  const clubId = input.clubId?.trim() || null;
  if (clubId) {
    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId: input.userId } },
      include: { club: true },
    });
    if (!membership || membership.status !== "ACTIVE") {
      return fail("CLUB", "선택한 동호회의 활성 회원이 아닙니다. 소속 동호회를 확인해 주세요.");
    }
    if (membership.club.status !== "ACTIVE") {
      return fail("CLUB_INACTIVE", "운영 중이 아닌 동호회는 체크인과 무료 혜택을 사용할 수 없습니다.");
    }
  } else {
    const affiliations = await prisma.clubMember.count({ where: { userId: input.userId, status: "ACTIVE" } });
    if (affiliations > 0) {
      return fail("CLUB", "운영 중인 동호회를 선택해야 체크인할 수 있습니다. 정지·접수 대기 동호회는 체크인할 수 없습니다.");
    }
  }
  const settings = await getSettings();
  const kstDate = kstDateString();
  const isTest = Boolean(user.isTest || (clubId ? (await prisma.club.findUnique({ where: { id: clubId }, select: { isTest: true } }))?.isTest : false));
  try {
    const row = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${input.userId} FOR UPDATE`;
      const saved = await tx.checkIn.create({
      data: {
        userId: input.userId,
        clubId,
        storeId: settings.storeId,
        kstDate,
        qrCodeId: qr.qrCodeId,
        qrKind: qr.kind,
        isTest,
      },
    });
      if (!isTest && !user.isDemo) await adjustPersonal(tx,input.userId,kstDate);
      return saved;
    });
    if (clubId && !isTest) {
      const { recordClubCheckinProgress } = await import("@/server/rewards");
      const { publishDisplayCheckin } = await import("@/server/display-events");
      await recordClubCheckinProgress(clubId, kstDate).catch(() => undefined);
      await publishDisplayCheckin(clubId).catch(() => undefined);
    }
    return ok({ id: row.id, kstDate, clubId });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return fail("DUPLICATE", "오늘은 이미 체크인했습니다. 같은 날짜의 중복 체크인은 방문 횟수에 포함되지 않습니다.");
    }
    throw error;
  }
}

export async function cancelCheckIn(input: { adminId: string; checkInId: string; reason: string }): Promise<Result<true>> {
  const reason = input.reason.trim();
  if (reason.length < 2) return fail("REASON", "정정 사유를 입력해 주세요.");
  const admin = await prisma.adminUser.findUnique({ where: { id: input.adminId } });
  if (!admin?.isActive) return fail("FORBIDDEN", "관리자만 체크인을 정정할 수 있습니다.");
  const row = await prisma.checkIn.findUnique({ where: { id: input.checkInId } });
  if (!row) return fail("CHECKIN", "체크인 기록을 찾을 수 없습니다.");
  if (row.cancelledAt) return fail("CANCELLED", "이미 취소된 체크인입니다.");
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${row.userId} FOR UPDATE`;
    await tx.checkIn.update({where:{id:row.id},data:{cancelledAt:new Date(),cancelReason:reason.slice(0,300),cancelledByAdminId:admin.id}});
    if(!row.isTest) await adjustPersonal(tx,row.userId,row.kstDate,true);
  });
  return ok(true);
}
