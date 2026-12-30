"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ClubMemberRole } from "@prisma/client";
import type { ActionState } from "@/lib/labels";
import { getAdminSession } from "@/server/auth/session";
import { adminCreateClub, adminUpdateClub, adminDeactivateClub, adminAddClubMember, adminSetClubRole, adminIssueClubInvitation, adminRevokeClubInvitation } from "@/server/admin-clubs";
const text = (form: FormData, key: string) => String(form.get(key) ?? "");
async function actor() { return (await getAdminSession())?.admin?.id; }
const denied = { error: "관리자 로그인이 필요합니다." };
function refresh(id: string) { revalidatePath("/admin/clubs"); revalidatePath(`/admin/clubs/${id}`); revalidatePath(`/clubs/${id}`); revalidatePath("/dashboard"); }

export async function createAdminClub(_state: ActionState, form: FormData): Promise<ActionState> {
  const adminId = await actor(); if (!adminId) return denied;
  const result = await adminCreateClub({ adminId, name: text(form, "name"), representativeName: text(form, "representativeName"), contactInfo: text(form, "contactInfo"), description: text(form, "description") });
  if (!result.ok) return { error: result.message };
  refresh(result.data.clubId); redirect(`/admin/clubs/${result.data.clubId}?created=1`);
}
export async function updateAdminClub(_state: ActionState, form: FormData): Promise<ActionState> {
  const adminId = await actor(); if (!adminId) return denied;
  const clubId = text(form, "clubId");
  const contactInfo = form.get("clearContact") === "on" ? "" : text(form, "contactInfo").trim() || undefined;
  const result = await adminUpdateClub({ adminId, clubId, name: text(form, "name"), representativeName: text(form, "representativeName"), contactInfo, description: text(form, "description") });
  if (!result.ok) return { error: result.message };
  refresh(clubId); return { ok: "동호회 정보를 저장했습니다." };
}
export async function deactivateAdminClub(_state: ActionState, form: FormData): Promise<ActionState> {
  const adminId = await actor(); if (!adminId) return denied;
  if (text(form, "confirm") !== "yes") return { error: "비활성화 확인이 필요합니다." };
  const clubId = text(form, "clubId");
  const result = await adminDeactivateClub({ adminId, clubId });
  if (!result.ok) return { error: result.message };
  refresh(clubId); redirect(`/admin/clubs/${clubId}?deactivated=1`);
}
export async function addAdminClubMember(_state: ActionState, form: FormData): Promise<ActionState> {
  const adminId = await actor(); if (!adminId) return denied;
  const clubId = text(form, "clubId");
  const result = await adminAddClubMember({ adminId, clubId, userId: text(form, "userId") });
  if (!result.ok) return { error: result.message };
  refresh(clubId); return { ok: "회원을 추가했습니다." };
}
export async function setAdminClubRole(_state: ActionState, form: FormData): Promise<ActionState> {
  const adminId = await actor(); if (!adminId) return denied;
  if (text(form, "role") === "LEADER" && form.get("confirmLeader") !== "on") return { error: "기존 회장이 일반 회원으로 변경됨을 확인해 주세요." };
  const clubId = text(form, "clubId");
  const result = await adminSetClubRole({ adminId, clubId, userId: text(form, "userId"), role: text(form, "role") as ClubMemberRole });
  if (!result.ok) return { error: result.message };
  refresh(clubId); return { ok: "회원 역할을 저장했습니다." };
}
export async function issueAdminClubInvitation(_state: ActionState, form: FormData): Promise<ActionState> {
  const adminId = await actor(); if (!adminId) return denied;
  const clubId = text(form, "clubId");
  const result = await adminIssueClubInvitation({ adminId, clubId, days: Number(text(form, "days")) });
  if (!result.ok) return { error: result.message };
  refresh(clubId); return { ok: "초대 링크를 발급했습니다." };
}
export async function revokeAdminClubInvitation(_state: ActionState, form: FormData): Promise<ActionState> {
  const adminId = await actor(); if (!adminId) return denied;
  if (text(form, "confirm") !== "yes") return { error: "폐기 확인이 필요합니다." };
  const clubId = text(form, "clubId");
  const result = await adminRevokeClubInvitation({ adminId, clubId, invitationId: text(form, "invitationId") });
  if (!result.ok) return { error: result.message };
  refresh(clubId); return { ok: "초대 링크를 폐기했습니다." };
}
