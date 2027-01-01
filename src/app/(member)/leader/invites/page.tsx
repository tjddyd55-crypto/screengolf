import { createInviteAction, revokeInviteAction } from "@/app/actions/leader";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { appUrl } from "@/lib/env";
import { formatKstDateTime } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { invitationState, openInvitationToken } from "@/server/clubs";
import { requireLeader } from "@/server/leader-guard";

export default async function InvitesPage({ searchParams }: { searchParams: Promise<{ confirm?: string }> }) {
  const query = await searchParams;
  const context = await requireLeader(["LEADER"]);
  const invites = await prisma.clubInvitation.findMany({
    where: { clubId: context.current!.clubId },
    orderBy: { createdAt: "desc" },
  });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">초대 링크</h1>
      <ActionForm action={createInviteAction}>
        <input type="hidden" name="clubId" value={context.current!.clubId} />
        <Field label="유효 일수">
          <input name="days" type="number" min={1} defaultValue={14} className={controlClass} />
        </Field>
        <SubmitButton>링크 발급</SubmitButton>
      </ActionForm>
      <ul className="space-y-3">
        {invites.map((invite) => {
          const token = openInvitationToken(invite.tokenSeal);
          const state = invitationState(invite);
          const url = token ? `${appUrl()}/invite/${token}?clubId=${invite.clubId}` : "다시 발급해 주세요";
          return (
            <li key={invite.id} className="rounded-3xl bg-white p-4 text-sm leading-6">
              <p className="break-all">{url}</p>
              <p className="text-muted">{state === "active" ? "사용 가능" : state === "expired" ? "만료" : "폐기"} {invite.expiresAt ? formatKstDateTime(invite.expiresAt) : "무기한"}</p>
              {state === "active" && query.confirm === invite.id ? (
                <ActionForm action={revokeInviteAction} className="mt-2 space-y-2">
                  <input type="hidden" name="invitationId" value={invite.id} />
                  <input type="hidden" name="confirm" value="yes" />
                  <p className="text-base">이 초대 링크를 폐기하면 더 이상 가입할 수 없습니다.</p>
                  <SubmitButton variant="danger">폐기 확인</SubmitButton>
                  <a href="/leader/invites" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold">취소</a>
                </ActionForm>
              ) : null}
              {state === "active" && query.confirm !== invite.id ? (
                <a href={`/leader/invites?confirm=${invite.id}`} className="mt-2 flex min-h-12 items-center justify-center rounded-2xl border border-danger/30 text-base font-semibold text-danger">
                  폐기
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
