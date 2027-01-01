"use server";

import { revalidatePath } from "next/cache";
import type { RewardConfirmMode, RewardPayoutMode, RewardScope } from "@prisma/client";
import type { ActionState } from "@/lib/labels";
import { getAdminSession } from "@/server/auth/session";
import { writeAudit } from "@/server/audit";
import { cancelCheckIn, rotateRealtimeQr } from "@/server/checkin";
import { cancelRewardPayout, confirmMonthClose, payReward, saveRewardEvent } from "@/server/rewards";
import { renameDisplayDevice } from "@/server/display-api";
import { prisma } from "@/lib/prisma";
import { updateSettings } from "@/server/settings";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

async function adminId(): Promise<string | ActionState> {
  const session = await getAdminSession();
  if (!session?.admin) return { error: "관리자 로그인이 필요합니다." };
  return session.admin.id;
}

export async function saveRewardEventAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const targets = text(formData, "targets").split(",").map((value) => Number(value.trim())).filter((value) => value > 0);
  const names = text(formData, "rewardNames").split(",").map((value) => value.trim()).filter(Boolean);
  if (targets.length === 0 || targets.length !== names.length) return { error: "목표 횟수와 상품명을 같은 개수로 입력해 주세요." };
  const clubIds = formData.getAll("clubIds").map((value) => String(value)).filter(Boolean);
  const { saveImage } = await import("@/server/images");
  const image = await saveImage(formData.get("image") instanceof File ? (formData.get("image") as File) : null);
  if (!image.ok) return { error: image.message };
  const descriptions = text(formData, "descriptions").split(",").map((value) => value.trim());
  const result = await saveRewardEvent(actor, {
    title: text(formData, "title"),
    startsOn: text(formData, "startsOn"),
    endsOn: text(formData, "endsOn"),
    applyMonth: text(formData, "applyMonth") || null,
    scope: (text(formData, "scope") === "SELECTED" ? "SELECTED" : "ALL") as RewardScope,
    clubIds,
    minActiveMembers: Number(text(formData, "minActiveMembers") || "5"),
    payoutMode: (text(formData, "payoutMode") === "CUMULATIVE" ? "CUMULATIVE" : "HIGHEST_ONLY") as RewardPayoutMode,
    confirmMode: (text(formData, "confirmMode") === "MONTH_CLOSE" ? "MONTH_CLOSE" : "INSTANT") as RewardConfirmMode,
    allowDuplicate: formData.get("allowDuplicate") === "on",
    displayPublic: formData.get("displayPublic") === "on",
    isActive: formData.get("isActive") === "on",
    tiers: targets.map((targetCount, index) => ({
      targetCount,
      rewardName: names[index] ?? "",
      description: descriptions[index] ?? "",
      quantity: Number(text(formData, "quantities").split(",")[index] ?? "1") || 1,
      validityDays: Number(text(formData, "validityDays")) || null,
      imageId: image.data,
    })),
  }, text(formData, "eventId") || undefined);
  if (!result.ok) return { error: result.message };
  await writeAudit({ adminId: actor, action: "REWARD_EVENT_SAVE", entityType: "RewardEvent", entityId: result.data.id });
  revalidatePath("/admin/rewards");
  return { ok: "상품 정책을 저장했습니다." };
}

export async function payRewardAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const result = await payReward({
    adminId: actor,
    achievementId: text(formData, "achievementId"),
    recipientName: text(formData, "recipientName"),
    memo: text(formData, "memo"),
  });
  if (!result.ok) return { error: result.message };
  await writeAudit({ adminId: actor, action: "REWARD_PAY", entityType: "RewardPayout", entityId: result.data.payoutId });
  revalidatePath("/admin/rewards");
  return { ok: "상품 지급을 기록했습니다." };
}

export async function cancelRewardAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const result = await cancelRewardPayout({ adminId: actor, payoutId: text(formData, "payoutId"), reason: text(formData, "reason") });
  if (!result.ok) return { error: result.message };
  await writeAudit({ adminId: actor, action: "REWARD_CANCEL", entityType: "RewardPayout", entityId: text(formData, "payoutId") });
  revalidatePath("/admin/rewards");
  return { ok: "지급을 취소했습니다. 기록은 보존됩니다." };
}

export async function confirmMonthCloseAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const result = await confirmMonthClose(actor, text(formData, "month"));
  if (!result.ok) return { error: result.message };
  await writeAudit({ adminId: actor, action: "REWARD_MONTH_CLOSE", entityType: "RewardAchievement", metadata: { month: text(formData, "month"), updated: result.data.updated } });
  revalidatePath("/admin/rewards");
  return { ok: `월 마감 확정 ${result.data.updated}건` };
}

export async function cancelCheckInAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const result = await cancelCheckIn({ adminId: actor, checkInId: text(formData, "checkInId"), reason: text(formData, "reason") });
  if (!result.ok) return { error: result.message };
  await writeAudit({ adminId: actor, action: "CHECKIN_CANCEL", entityType: "CheckIn", entityId: text(formData, "checkInId"), metadata: { reason: text(formData, "reason") } });
  revalidatePath("/admin/checkins");
  return { ok: "체크인을 취소했습니다. 실적에서 제외됩니다." };
}

export async function saveQrSettingsAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  await updateSettings({
    qrMode: text(formData, "qrMode") === "REALTIME" ? "REALTIME" : "LEGACY",
    qrTtlSeconds: Number(text(formData, "qrTtlSeconds") || "60"),
    storeNetworkCheckEnabled: formData.get("storeNetworkCheckEnabled") === "on",
    displayAdminUrl: text(formData, "displayAdminUrl"),
  });
  await writeAudit({ adminId: actor, action: "QR_SETTINGS", entityType: "AppSetting", entityId: "app" });
  revalidatePath("/admin/qr");
  return { ok: "QR 설정을 저장했습니다." };
}

export async function rotateQrAction(state: ActionState, formData: FormData): Promise<ActionState> {
  void state;
  void formData;
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const result = await rotateRealtimeQr();
  await prisma.displayCommand.create({ data: { type: "ROTATE_QR" } });
  await writeAudit({ adminId: actor, action: "QR_ROTATE", entityType: "AppSetting", entityId: "app", metadata: { generation: result.generation } });
  revalidatePath("/admin/qr");
  return { ok: "실시간 QR을 강제로 재발급했습니다." };
}

export async function refreshDisplayAction(state: ActionState, formData: FormData): Promise<ActionState> {
  void state;
  void formData;
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  await prisma.displayCommand.create({ data: { type: "REFRESH" } });
  await writeAudit({ adminId: actor, action: "DISPLAY_REFRESH", entityType: "DisplayCommand" });
  revalidatePath("/admin/displays");
  return { ok: "전광판 새로고침 명령을 보냈습니다." };
}

export async function renameDisplayDeviceAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const deviceId = text(formData, "deviceId");
  const adminLabel = text(formData, "adminLabel");
  if (adminLabel.length < 1) return { error: "장비 이름을 입력해 주세요." };
  if (!(await renameDisplayDevice(deviceId, adminLabel))) return { error: "장비를 찾지 못했습니다." };
  await writeAudit({ adminId: actor, action: "DISPLAY_DEVICE_RENAME", entityType: "DisplayDevice", entityId: deviceId, metadata: { label: adminLabel } });
  revalidatePath("/admin/displays");
  return { ok: "장비 이름을 저장했습니다." };
}

export async function changeAdminPasswordAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const { changeAdminPassword } = await import("@/server/auth/admin");
  const result = await changeAdminPassword({
    adminId: actor,
    currentPassword: text(formData, "currentPassword"),
    nextPassword: text(formData, "nextPassword"),
    confirmation: text(formData, "confirmation"),
  });
  if (!result.ok) return { error: result.message };
  return { ok: "비밀번호를 변경했습니다. 다시 로그인해 주세요." };
}

export async function saveClubDisplayAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await adminId();
  if (typeof actor !== "string") return actor;
  const clubId = text(formData, "clubId");
  await prisma.club.update({
    where: { id: clubId },
    data: { displayPublic: formData.get("displayPublic") === "on", isTest: formData.get("isTest") === "on" },
  });
  await writeAudit({ adminId: actor, action: "CLUB_DISPLAY", entityType: "Club", entityId: clubId });
  revalidatePath(`/admin/clubs/${clubId}`);
  return { ok: "전광판 공개 설정을 저장했습니다." };
}
