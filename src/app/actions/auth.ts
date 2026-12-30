"use server";

import { redirect } from "next/navigation";
import type { ActionState } from "@/lib/labels";
import { optionalNext, safeNext } from "@/lib/utils";
import { isPhoneVerificationRequired } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { normalizeKrMobile } from "@/lib/phone";
import { requestVerificationCode, verifyPhoneCode } from "@/server/sms/verification";
import { registerMember } from "@/server/members";
import { bootstrapAdmin, loginAdmin } from "@/server/auth/admin";
import {
  clearAdminSession,
  clearMemberSession,
  clearPhoneProof,
  clientMeta,
  createAdminSession,
  createMemberSession,
  readPhoneProof,
  setPhoneProof,
} from "@/server/auth/session";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "");
}

export async function sendSignupCode(_state: ActionState, formData: FormData): Promise<ActionState> {
  const meta = await clientMeta();
  const phone = normalizeKrMobile(text(formData, "phone"));
  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing && !existing.deletionRequestedAt) {
    return { error: existing.status === "WITHDRAWN" ? "탈퇴한 번호입니다." : "이미 가입된 번호입니다. 로그인해 주세요." };
  }
  const result = await requestVerificationCode({ phone, purpose: "SIGNUP", ip: meta.ip });
  if (!result.ok) return { error: result.message };
  const invite = text(formData, "inviteToken");
  const clubId = text(formData, "clubId");
  const next = optionalNext(text(formData, "next"));
  const params = new URLSearchParams({ phone: result.data.phone });
  if (invite) params.set("inviteToken", invite);
  if (clubId) params.set("clubId", clubId);
  if (next) params.set("next", next);
  redirect(`/join/verify?${params.toString()}`);
}

export async function verifySignupCode(_state: ActionState, formData: FormData): Promise<ActionState> {
  const meta = await clientMeta();
  const result = await verifyPhoneCode({
    phone: text(formData, "phone"),
    code: text(formData, "code"),
    purpose: "SIGNUP",
    ip: meta.ip,
  });
  if (!result.ok) return { error: result.message };
  await setPhoneProof(result.data.phone);
  const params = new URLSearchParams();
  if (text(formData, "inviteToken")) params.set("inviteToken", text(formData, "inviteToken"));
  if (text(formData, "clubId")) params.set("clubId", text(formData, "clubId"));
  const next = optionalNext(text(formData, "next"));
  if (next) params.set("next", next);
  const qs = params.toString();
  redirect(qs ? `/join/profile?${qs}` : "/join/profile");
}

export async function completeSignup(_state: ActionState, formData: FormData): Promise<ActionState> {
  if (!isPhoneVerificationRequired() && text(formData, "phone")) {
    await setPhoneProof(normalizeKrMobile(text(formData, "phone")));
  }
  if (isPhoneVerificationRequired() && !(await readPhoneProof()) && !text(formData, "phone")) {
    return { error: "휴대폰 인증이 필요합니다. 다시 인증해 주세요." };
  }
  const phone = await readPhoneProof();
  if (!phone) return { error: "휴대폰 인증이 만료되었습니다. 다시 인증해 주세요." };
  const meta = await clientMeta();
  const result = await registerMember({
    phone,
    name: text(formData, "name"),
    nickname: text(formData, "nickname"),
    clubId: text(formData, "clubId") || undefined,
    inviteToken: text(formData, "inviteToken") || undefined,
    inviteClubId: text(formData, "inviteClubId") || undefined,
    agreeTerms: formData.get("agreeTerms") === "on",
    agreePrivacy: formData.get("agreePrivacy") === "on",
    ip: meta.ip,
  });
  if (!result.ok) return { error: result.message };
  await createMemberSession(result.data.userId, meta);
  await clearPhoneProof();
  const next = optionalNext(text(formData, "next"));
  if (next && !text(formData, "inviteToken")) redirect(next);
  redirect(result.data.clubId ? "/dashboard" : "/join/done");
}

export async function sendLoginCode(_state: ActionState, formData: FormData): Promise<ActionState> {
  const meta = await clientMeta();
  const phone = normalizeKrMobile(text(formData, "phone"));
  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user || user.deletionRequestedAt) return { error: "가입되지 않은 번호입니다. 먼저 가입해 주세요." };
  if (user.status === "WITHDRAWN") return { error: "탈퇴한 계정입니다. 매장에 문의해 주세요." };
  if (user.status === "SUSPENDED") return { error: "이용이 정지된 계정입니다. 매장에 문의해 주세요." };
  const result = await requestVerificationCode({ phone, purpose: "LOGIN", ip: meta.ip });
  if (!result.ok) return { error: result.message };
  const next = safeNext(text(formData, "next"));
  redirect(`/login/verify?phone=${encodeURIComponent(phone)}&next=${encodeURIComponent(next)}`);
}

export async function verifyLoginCode(_state: ActionState, formData: FormData): Promise<ActionState> {
  const meta = await clientMeta();
  const phone = normalizeKrMobile(text(formData, "phone"));
  const result = await verifyPhoneCode({ phone, code: text(formData, "code"), purpose: "LOGIN", ip: meta.ip });
  if (!result.ok) return { error: result.message };
  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user || user.status !== "ACTIVE" || user.deletionRequestedAt) return { error: "로그인할 수 없는 계정입니다." };
  await createMemberSession(user.id, meta);
  redirect(safeNext(text(formData, "next")));
}

export async function logoutMember(): Promise<void> {
  await clearMemberSession();
  redirect("/");
}

export async function logoutAdmin(): Promise<void> {
  await clearAdminSession();
  redirect("/admin/login");
}

export async function submitAdminLogin(_state: ActionState, formData: FormData): Promise<ActionState> {
  const result = await loginAdmin({ username: text(formData, "username"), password: text(formData, "password") });
  if (!result.ok) return { error: result.message };
  await createAdminSession(result.data.id, await clientMeta());
  redirect("/admin");
}

export async function submitAdminBootstrap(_state: ActionState, formData: FormData): Promise<ActionState> {
  const result = await bootstrapAdmin({
    token: text(formData, "token"),
    username: text(formData, "username"),
    password: text(formData, "password"),
    name: text(formData, "name"),
  });
  if (!result.ok) return { error: result.message };
  redirect("/admin/login?bootstrapped=1");
}
