import { changeRoleAction, removeMemberAction } from "@/app/actions/leader";
import { ActionForm, SubmitButton, controlClass } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { prisma } from "@/lib/prisma";
import { requireLeader } from "@/server/leader-guard";

export default async function LeaderMembersPage({ searchParams }: { searchParams: Promise<{ confirm?: string }> }) {
  const context = await requireLeader(["LEADER"]);
  const query = await searchParams;
  const members = await prisma.clubMember.findMany({
    where: { clubId: context.current!.clubId, status: "ACTIVE" },
    include: { user: { select: { nickname: true, status: true } } },
    orderBy: { joinedAt: "asc" },
  });
  const clubId = context.current!.clubId;
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">회원</h1>
      <ul className="space-y-3" data-testid="leader-members">
        {members.map((member) => {
          const confirming = query.confirm === member.id;
          return (
            <li key={member.id} id={`member-${member.id}`} className="rounded-3xl bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-base font-semibold">{member.user.nickname}</p>
                <span className="flex shrink-0 items-center gap-2">
                  <StatusBadge kind="role" value={member.role} />
                  {member.user.status !== "ACTIVE" ? <StatusBadge kind="user" value={member.user.status} /> : null}
                </span>
              </div>
              <details className="mt-3" open={confirming}>
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center rounded-2xl border border-line text-base font-semibold">
                  관리
                </summary>
                <ActionForm action={changeRoleAction} className="mt-3 space-y-2">
                  <input type="hidden" name="clubId" value={clubId} />
                  <input type="hidden" name="memberId" value={member.id} />
                  <select name="role" defaultValue={member.role} className={controlClass}>
                    <option value="LEADER">동호회장</option>
                    <option value="STAFF">운영진</option>
                    <option value="MEMBER">회원</option>
                  </select>
                  <SubmitButton>역할 저장</SubmitButton>
                </ActionForm>
                {confirming ? (
                  <ActionForm action={removeMemberAction} className="mt-3 space-y-2">
                    <input type="hidden" name="clubId" value={clubId} />
                    <input type="hidden" name="memberId" value={member.id} />
                    <input type="hidden" name="confirm" value="yes" />
                    <p className="text-base">이 회원을 동호회에서 탈퇴 처리합니다.</p>
                    <SubmitButton variant="danger">탈퇴 확인</SubmitButton>
                    <a href="/leader/members" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold">취소</a>
                  </ActionForm>
                ) : (
                  <a href={`/leader/members?confirm=${member.id}#member-${member.id}`} className="mt-3 flex min-h-12 items-center justify-center rounded-2xl border border-danger/30 text-base font-semibold text-danger">
                    탈퇴 처리
                  </a>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
