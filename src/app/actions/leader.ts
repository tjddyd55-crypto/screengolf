"use server";

import { revalidatePath } from "next/cache";
import type { ClubMemberRole } from "@prisma/client";
import type { ActionState } from "@/lib/labels";
import { parseKstInput } from "@/lib/kst";
import { memberContext } from "@/server/member-context";
import {
  decideJoinRequest,
  issueInvitation,
  revokeInvitation,
  setMemberRole,
  updateClubProfile,
  withdrawMember,
} from "@/server/clubs";
import { prisma } from "@/lib/prisma";
import { assertClubRole } from "@/server/clubs";
import { saveTournamentScore } from "@/server/tournaments";
import { saveImage } from "@/server/images";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "");
}

async function leaderId(): Promise<string | ActionState> {
  const context = await memberContext();
  if (!context) return { error: "로그인이 만료되었습니다." };
  return context.user.id;
}

export async function updateMyClub(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  const result = await updateClubProfile({
    actorUserId: actor,
    clubId: text(formData, "clubId"),
    name: text(formData, "name"),
    description: text(formData, "description"),
    contactInfo: text(formData, "contactInfo"),
    primaryDays: text(formData, "primaryDays"),
    regularMeeting: text(formData, "regularMeeting"),
  });
  if (!result.ok) return { error: result.message };
  revalidatePath(`/clubs/${result.data.clubId}`);
  return { ok: "동호회 정보를 저장했습니다." };
}

export async function decideRequestAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  const result = await decideJoinRequest({
    actorUserId: actor,
    requestId: text(formData, "requestId"),
    approve: text(formData, "decision") === "approve",
  });
  if (!result.ok) return { error: result.message };
  revalidatePath("/leader/requests");
  return { ok: text(formData, "decision") === "approve" ? "가입을 승인했습니다." : "가입을 거절했습니다." };
}

export async function changeRoleAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  const role = text(formData, "role") as ClubMemberRole;
  if (!["LEADER", "STAFF", "MEMBER"].includes(role)) return { error: "역할을 선택해 주세요." };
  const result = await setMemberRole({ actorUserId: actor, clubId: text(formData, "clubId"), memberId: text(formData, "memberId"), role });
  if (!result.ok) return { error: result.message };
  return { ok: "역할을 변경했습니다." };
}

export async function removeMemberAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  if (text(formData, "confirm") !== "yes") return { error: "탈퇴 처리 전에 한 번 더 확인해 주세요." };
  const result = await withdrawMember({ actorUserId: actor, clubId: text(formData, "clubId"), memberId: text(formData, "memberId") });
  if (!result.ok) return { error: result.message };
  return { ok: "회원을 탈퇴 처리했습니다." };
}

export async function createInviteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  const days = Number(text(formData, "days") || "14");
  const expiresAt = Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86400000) : null;
  const result = await issueInvitation({ actorUserId: actor, clubId: text(formData, "clubId"), expiresAt });
  if (!result.ok) return { error: result.message };
  revalidatePath("/leader/invites");
  return { ok: result.data.url };
}

export async function revokeInviteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  if (text(formData, "confirm") !== "yes") return { error: "폐기 전에 한 번 더 확인해 주세요." };
  const result = await revokeInvitation({ actorUserId: actor, invitationId: text(formData, "invitationId") });
  if (!result.ok) return { error: result.message };
  return { ok: "초대 링크를 폐기했습니다." };
}

export async function createNoticeAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  const clubId = text(formData, "clubId");
  const allowed = await assertClubRole(actor, clubId, ["LEADER", "STAFF"]);
  if (!allowed) return { error: "본인 동호회 공지만 작성할 수 있습니다." };
  const title = text(formData, "title").trim();
  const body = text(formData, "body").trim();
  if (title.length < 2 || body.length < 2) return { error: "제목과 내용을 입력해 주세요." };
  const image = await saveImage(formData.get("image") instanceof File ? (formData.get("image") as File) : null);
  if (!image.ok) return { error: image.message };
  await prisma.announcement.create({
    data: {
      title,
      body,
      imageId: image.data,
      scope: "CLUB",
      clubId,
      status: "PUBLISHED",
      publishedAt: new Date(),
      authorUserId: actor,
    },
  });
  revalidatePath("/dashboard");
  return { ok: "공지를 게시했습니다." };
}

export async function createMeetingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  const clubId = text(formData, "clubId");
  const allowed = await assertClubRole(actor, clubId, ["LEADER", "STAFF"]);
  if (!allowed) return { error: "본인 동호회 일정만 등록할 수 있습니다." };
  const starts = parseKstInput(text(formData, "startsAt"));
  if (!starts) return { error: "모임 일시를 확인해 주세요." };
  await prisma.clubEvent.create({
    data: {
      clubId,
      title: text(formData, "title").trim() || "정기모임",
      startsAt: starts,
      description: text(formData, "description").trim() || null,
      locationNote: "일산 가자 24시 스크린 골프",
    },
  });
  revalidatePath("/leader/meetings");
  revalidatePath("/dashboard");
  return { ok: "정기모임을 등록했습니다." };
}

export async function leaderScoreAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await leaderId();
  if (typeof actor !== "string") return actor;
  const result = await saveTournamentScore({
    tournamentId: text(formData, "tournamentId"),
    participantId: text(formData, "participantId"),
    score: Number(text(formData, "score")),
    userId: actor,
  });
  if (!result.ok) return { error: result.message };
  return { ok: "점수를 저장하고 순위를 다시 계산했습니다." };
}
