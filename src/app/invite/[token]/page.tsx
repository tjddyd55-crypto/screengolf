import Link from "next/link";
import { InvalidLink } from "@/components/invalid-link";
import { StoreMark } from "@/components/store-mark";
import { acceptInvitation, findInvitation, invitationState } from "@/server/clubs";
import { memberContext } from "@/server/member-context";
import { redirect } from "next/navigation";

import type { Metadata } from "next";
import { cache } from "react";
import { STORE_NAME } from "@/lib/brand";

const getInvite = cache(findInvitation);

type InviteProps = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ clubId?: string; error?: string }>;
};

export async function generateMetadata({ params, searchParams }: InviteProps): Promise<Metadata> {
  const { token } = await params;
  const invitation = await getInvite(token, (await searchParams).clubId);
  const robots = { index: false, follow: false };
  if (!invitation || invitation.club.status !== "ACTIVE" || invitationState(invitation) !== "active") {
    return { robots };
  }
  const title = `${invitation.club.name} 동호회 초대`;
  const description = `${STORE_NAME}에서 동호회에 가입하고 함께 체크인하세요.`;
  return { title, description, robots, openGraph: { title, description, siteName: STORE_NAME, type: "website" } };
}

async function acceptAction(formData: FormData) {
  "use server";
  const context = await memberContext();
  if (!context) redirect("/login");
  const result = await acceptInvitation({
    userId: context.user.id,
    token: String(formData.get("token") ?? ""),
    clubId: String(formData.get("clubId") ?? "") || undefined,
  });
  if (!result.ok) redirect(`/invite/${formData.get("token")}?error=1`);
  redirect(`/clubs/${result.data.clubId}`);
}

export default async function InvitePage({
  params,
  searchParams,
}: InviteProps) {
  const { token } = await params;
  const query = await searchParams;
  const invitation = await getInvite(token, query.clubId);
  if (!invitation || invitation.club.status !== "ACTIVE" || invitationState(invitation) !== "active") {
    return (
      <InvalidLink
        title="유효하지 않거나 만료된 초대 링크입니다"
        body="링크가 틀렸거나 기간이 끝났거나 폐기되었습니다. 동호회장에게 새 초대를 요청해 주세요."
        retryHref="/"
      />
    );
  }
  const state = invitationState(invitation);
  const context = await memberContext();
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <StoreMark />
      <h1 className="mt-2 text-2xl font-bold">{invitation.club.name} 초대</h1>
      <p className="mt-2 text-sm leading-6">{invitation.club.description}</p>
      {state !== "active" ? <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm">{state === "expired" ? "만료된 초대입니다." : "폐기된 초대입니다."}</p> : null}
      {query.error ? <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-danger">초대에 참여하지 못했습니다.</p> : null}
      {state === "active" && context ? (
        <form action={acceptAction} className="mt-6">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="clubId" value={invitation.clubId} />
          <button className="min-h-12 w-full rounded-2xl bg-pine font-semibold text-white">이 동호회에 가입</button>
        </form>
      ) : null}
      {state === "active" && !context ? (
        <Link href={`/join?inviteToken=${encodeURIComponent(token)}&clubId=${invitation.clubId}`} className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-pine font-semibold text-white">
          가입하고 참여
        </Link>
      ) : null}
    </main>
  );
}
