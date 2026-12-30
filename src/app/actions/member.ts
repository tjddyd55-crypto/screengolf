"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/labels";
import { anonymizeSelf, withdrawSelf } from "@/server/members";
import { applyToClub, createClubApplication } from "@/server/clubs";
import { performCheckIn } from "@/server/checkin";
import { claimBenefit } from "@/server/benefits";
import { clearMemberSession, setCurrentClub, clientMeta } from "@/server/auth/session";
import { memberContext } from "@/server/member-context";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "");
}

async function actor() {
  const context = await memberContext();
  if (!context) redirect("/login?reason=expired");
  return context;
}

export async function submitCheckIn(_state: ActionState, formData: FormData): Promise<ActionState> {
  const context = await actor();
  const result = await performCheckIn({
    userId: context.user.id,
    clubId: text(formData, "clubId"),
    qrToken: text(formData, "token"),
  });
  if (!result.ok) return { error: result.message };
  redirect(`/checkin/done?id=${encodeURIComponent(result.data.id)}`);
}

export async function submitBenefit(_state: ActionState, formData: FormData): Promise<ActionState> {
  const context = await actor();
  const result = await claimBenefit({ userId: context.user.id, itemId: text(formData, "itemId") });
  if (!result.ok) return { error: result.message };
  redirect("/benefits?done=1");
}

export async function switchClub(formData: FormData): Promise<void> {
  const context = await actor();
  const clubId = text(formData, "clubId");
  const allowed = context.memberships.some((membership) => membership.clubId === clubId && membership.status === "ACTIVE");
  if (!allowed) redirect("/dashboard");
  await setCurrentClub(clubId);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function submitClubApplication(_state: ActionState, formData: FormData): Promise<ActionState> {
  const meta = await clientMeta();
  const result = await createClubApplication({
    ip: meta.ip,
    website: text(formData, "website"),
    name: text(formData, "name"),
    representativeName: text(formData, "representativeName"),
    description: text(formData, "description"),
    contactInfo: text(formData, "contactPhone"),
    primaryDays: text(formData, "primaryDays"),
    regularMeeting: text(formData, "regularMeeting"),
  });
  if (!result.ok) return { error: result.message };
  redirect("/clubs/apply?received=1");
}

export async function submitJoinRequest(_state: ActionState, formData: FormData): Promise<ActionState> {
  const context = await actor();
  const result = await applyToClub({ userId: context.user.id, clubId: text(formData, "clubId"), message: text(formData, "message") });
  if (!result.ok) return { error: result.message };
  return { ok: "가입 신청을 보냈습니다. 동호회장 승인 후 활동할 수 있습니다." };
}

export async function submitProfileUpdate(_state: ActionState, formData: FormData): Promise<ActionState> {
  const context = await actor();
  const { updateMemberProfile } = await import("@/server/members");
  const result = await updateMemberProfile({
    userId: context.user.id,
    name: text(formData, "name"),
    nickname: text(formData, "nickname"),
  });
  if (!result.ok) return { error: result.message };
  revalidatePath("/mypage");
  revalidatePath("/dashboard");
  return { ok: "회원정보를 저장했습니다." };
}

export async function submitWithdraw(): Promise<void> {
  const context = await actor();
  await withdrawSelf(context.user.id);
  await clearMemberSession();
  redirect("/?withdrawn=1");
}

export async function submitAnonymize(_state: ActionState, _formData: FormData): Promise<ActionState> {
  const context = await actor();
  const result = await anonymizeSelf(context.user.id);
  if (!result.ok) return { error: result.message };
  await clearMemberSession();
  redirect("/?deleted=1");
}
