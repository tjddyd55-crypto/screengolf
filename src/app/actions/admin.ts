"use server";

import { revalidatePath } from "next/cache";
import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import type { AnnouncementScope, AnnouncementStatus, BenefitCategory, ClubStatus } from "@prisma/client";
import type { ActionState } from "@/lib/labels";
import { parseKstInput } from "@/lib/kst";
import { saveAnnouncement } from "@/server/announcements";
import { cookieSecure, requireAuthSecret } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/server/auth/session";
import { writeAudit } from "@/server/audit";
import { decideClubApplication, setClubStatus } from "@/server/clubs";
import { setUserStatus } from "@/server/members";
import { changeStock, createInventoryItem, recordInventoryAudit } from "@/server/inventory";
import { updateSettings } from "@/server/settings";
import { saveImage } from "@/server/images";
import { issueQr } from "@/server/checkin";
import { saveTournamentScore } from "@/server/tournaments";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

async function adminId(): Promise<string | ActionState> {
  const session = await getAdminSession();
  if (!session?.admin) return { error: "관리자 로그인이 필요합니다." };
  return session.admin.id;
}

export async function adminClubStatus(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const status = text(formData, "status") as ClubStatus;
  if (!["PENDING", "ACTIVE", "SUSPENDED", "REJECTED", "HOLD"].includes(status)) return { error: "상태를 선택해 주세요." };
  const result = await setClubStatus({ adminId: actor, clubId: text(formData, "clubId"), status });
  if (!result.ok) return { error: result.message };
  const named = await prisma.club.findUnique({ where: { id: text(formData, "clubId") }, select: { name: true } });
  await writeAudit({
    adminId: actor,
    action: "CLUB_STATUS",
    entityType: "Club",
    entityId: text(formData, "clubId"),
    metadata: { status, clubName: named?.name ?? "" },
  });
  revalidatePath("/admin/clubs");
  return { ok: "동호회 상태를 변경했습니다." };
}

export async function adminDecideClub(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  if (text(formData, "confirm") !== "yes") return { error: "확인이 필요합니다." };
  const decision = text(formData, "decision");
  if (decision !== "ACTIVE" && decision !== "HOLD" && decision !== "REJECTED") return { error: "처리할 수 없는 상태입니다." };
  const result = await decideClubApplication({
    adminId: actor,
    clubId: text(formData, "clubId"),
    decision,
    memo: text(formData, "memo"),
  });
  if (!result.ok) return { error: result.message };
  revalidatePath("/admin/clubs");
  if (decision === "ACTIVE") return { ok: "신청을 승인했습니다. 무료 혜택은 인증 회원 5명 이후에 열립니다." };
  if (decision === "HOLD") return { ok: "신청을 보류했습니다." };
  return { ok: "신청을 거절했습니다." };
}

export async function adminUserStatus(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const status = text(formData, "status") === "SUSPENDED" ? "SUSPENDED" : "ACTIVE";
  const result = await setUserStatus({ adminId: actor, userId: text(formData, "userId"), status });
  if (!result.ok) return { error: result.message };
  await writeAudit({ adminId: actor, action: "USER_STATUS", entityType: "User", entityId: text(formData, "userId"), metadata: { status } });
  return { ok: status === "SUSPENDED" ? "회원을 정지했습니다." : "정지를 해제했습니다." };
}

export async function revealPhoneAction(formData: FormData): Promise<void> {
  const actor = await adminId();
  if (typeof actor !== "string") return;
  const userId = text(formData, "userId");
  await writeAudit({ adminId: actor, action: "REVEAL_PHONE", entityType: "User", entityId: userId });
  const exp = Date.now() + 2 * 60 * 1000;
  const payload = `${userId}.${exp}`;
  const sig = createHmac("sha256", requireAuthSecret()).update(payload).digest("base64url");
  const jar = await cookies();
  jar.set(`gaja_reveal_${userId}`, `${exp}.${sig}`, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 120 });
  revalidatePath(`/admin/app-members/${userId}`);
}

export async function revealClubPhoneAction(formData: FormData): Promise<void> {
  const actor = await adminId();
  if (typeof actor !== "string") return;
  const club = await prisma.club.findUnique({ where: { id: text(formData, "clubId") }, select: { id: true, name: true } });
  if (!club) return;
  const { sanitizeAuditText } = await import("@/lib/audit-view");
  await writeAudit({ adminId: actor, action: "REVEAL_PHONE", entityType: "Club", entityId: club.id, metadata: { clubName: sanitizeAuditText(club.name) } });
  const subject = `club_${club.id}`;
  const exp = Date.now() + 2 * 60 * 1000;
  const sig = createHmac("sha256", requireAuthSecret()).update(`${subject}.${exp}`).digest("base64url");
  const jar = await cookies();
  jar.set(`gaja_reveal_${subject}`, `${exp}.${sig}`, { httpOnly: true, secure: cookieSecure(), sameSite: "lax", path: "/", maxAge: 120 });
  revalidatePath(`/admin/clubs/${club.id}`);
}

export async function createItemAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const category = text(formData, "category") === "SNACK" ? "SNACK" : "DRINK";
  const image = await saveImage(formData.get("image") instanceof File ? (formData.get("image") as File) : null);
  if (!image.ok) return { error: image.message };
  const result = await createInventoryItem({
    adminId: actor,
    name: text(formData, "name"),
    category: category as BenefitCategory,
    unitCost: Number(text(formData, "unitCost")),
    quantity: Number(text(formData, "quantity")),
    isFreeItem: formData.get("isFreeItem") === "on",
    imageId: image.data,
  });
  if (!result.ok) return { error: result.message };
  revalidatePath("/admin/inventory");
  return { ok: "품목을 등록했습니다." };
}

export async function stockAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const result = await changeStock({
    adminId: actor,
    itemId: text(formData, "itemId"),
    delta: Number(text(formData, "delta")),
    type: text(formData, "type") === "INBOUND" ? "INBOUND" : "ADJUSTMENT",
    note: text(formData, "note"),
  });
  if (!result.ok) return { error: result.message };
  revalidatePath("/admin/inventory");
  revalidatePath(`/admin/inventory/${text(formData, "itemId")}`);
  return { ok: `재고가 ${result.data.quantityOnHand}개로 변경되었습니다.` };
}

export async function auditStockAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const result = await recordInventoryAudit({
    adminId: actor,
    itemId: text(formData, "itemId"),
    actualQty: Number(text(formData, "actualQty")),
    note: text(formData, "note"),
  });
  if (!result.ok) return { error: result.message };
  revalidatePath("/admin/inventory");
  revalidatePath(`/admin/inventory/${text(formData, "itemId")}`);
  return { ok: `실사 차이를 기록했습니다. 차이 ${result.data.difference}` };
}

export async function saveSettingsAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  await updateSettings({
    storeName: text(formData, "storeName"),
    logoText: text(formData, "logoText"),
    benefitCopy: text(formData, "benefitCopy"),
    benefitEnabled: formData.get("benefitEnabled") === "on",
    dailyBenefitLimit: formData.get("benefitEnabled") === "on" ? 1 : 0,
    minClubMembers: Number(text(formData, "minClubMembers")),
    operatingMode: text(formData, "operatingMode") === "live" ? "live" : "staging",
    signupsEnabled: formData.get("signupsEnabled") === "on",
    pass10Price: Number(text(formData, "pass10Price")),
    nightFlatPrice: Number(text(formData, "nightFlatPrice")),
    nightFlatHours: text(formData, "nightFlatHours"),
  });
  await writeAudit({ adminId: actor, action: "SETTINGS_UPDATE", entityType: "AppSetting", entityId: "app" });
  return { ok: "서비스 설정을 저장했습니다." };
}

export async function saveAnnouncementAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const title = text(formData, "title");
  const body = text(formData, "body");
  if (title.length < 2 || body.length < 2) return { error: "제목과 내용을 입력해 주세요." };
  const image = await saveImage(formData.get("image") instanceof File ? (formData.get("image") as File) : null);
  if (!image.ok) return { error: image.message };
  const scope = (text(formData, "scope") === "CLUB" ? "CLUB" : "GLOBAL") as AnnouncementScope;
  const status = (text(formData, "status") === "DRAFT" ? "DRAFT" : "PUBLISHED") as AnnouncementStatus;
  await saveAnnouncement({
    adminId: actor,
    id: text(formData, "id") || undefined,
    title,
    body,
    imageId: image.data,
    scope,
    clubId: text(formData, "clubId") || null,
    status,
  });
  revalidatePath("/dashboard");
  return { ok: "공지를 저장했습니다." };
}

export async function deleteAnnouncementAction(formData: FormData): Promise<void> {
  const actor = await adminId();
  if (typeof actor !== "string") return;
  if (text(formData, "confirm") !== "yes") return;
  const id = text(formData, "id");
  await prisma.announcement.delete({ where: { id } });
  await writeAudit({ adminId: actor, action: "NOTICE_DELETE", entityType: "Announcement", entityId: id });
  revalidatePath("/admin/announcements");
}

export async function createTournamentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const eventDate = parseKstInput(text(formData, "eventDate"));
  if (!eventDate) return { error: "경기 날짜를 확인해 주세요." };
  const names = text(formData, "participants").split(",").map((name) => name.trim()).filter(Boolean);
  const tournament = await prisma.tournament.create({
    data: {
      name: text(formData, "name"),
      clubId: text(formData, "clubId") || null,
      eventDate,
      format: text(formData, "format") || "스트로크",
      tieBreak: text(formData, "tieBreak") === "SHARED_RANK_DENSE" ? "SHARED_RANK_DENSE" : "SHARED_RANK_SKIP",
      awardInfo: text(formData, "awardInfo") || null,
      participants: { create: names.map((displayName) => ({ displayName })) },
    },
  });
  await writeAudit({ adminId: actor, action: "TOURNAMENT_CREATE", entityType: "Tournament", entityId: tournament.id });
  revalidatePath("/admin/tournaments");
  return { ok: "대회를 등록했습니다." };
}

export async function adminScoreAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const result = await saveTournamentScore({
    tournamentId: text(formData, "tournamentId"),
    participantId: text(formData, "participantId"),
    score: Number(text(formData, "score")),
    adminId: actor,
  });
  if (!result.ok) return { error: result.message };
  await writeAudit({ adminId: actor, action: "TOURNAMENT_SCORE", entityType: "Tournament", entityId: text(formData, "tournamentId") });
  revalidatePath(`/admin/tournaments/${text(formData, "tournamentId")}`);
  revalidatePath(`/tournaments/${text(formData, "tournamentId")}`);
  return { ok: "점수를 저장했습니다." };
}

export async function addParticipantAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const displayName = text(formData, "displayName");
  if (displayName.length < 1) return { error: "참가자 이름을 입력해 주세요." };
  await prisma.tournamentParticipant.create({ data: { tournamentId: text(formData, "tournamentId"), displayName } });
  revalidatePath(`/admin/tournaments/${text(formData, "tournamentId")}`);
  return { ok: "참가자를 추가했습니다." };
}

export async function issueQrAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const { getSettings } = await import("@/server/settings");
  if ((await getSettings()).qrMode === "REALTIME") return { error: "실시간 QR 모드에서는 고정 QR을 발급할 수 없습니다." };
  const result = await issueQr({ adminId: actor, label: text(formData, "label") });
  if (!result.ok) return { error: result.message };
  await writeAudit({ adminId: actor, action: "QR_ISSUE", entityType: "QrCode", entityId: result.data.id });
  return { ok: "QR을 발급했습니다. 이전 QR은 사용할 수 없습니다." };
}

export async function revokeQrAction(formData: FormData): Promise<void> {
  const actor = await adminId();
  if (typeof actor !== "string") return;
  if (text(formData, "confirm") !== "yes") return;
  const id = text(formData, "id");
  await prisma.qrCode.update({ where: { id }, data: { isActive: false, revokedAt: new Date() } });
  await writeAudit({ adminId: actor, action: "QR_REVOKE", entityType: "QrCode", entityId: id });
  revalidatePath("/admin/qr");
}
