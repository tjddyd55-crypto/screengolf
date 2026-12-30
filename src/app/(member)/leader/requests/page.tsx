import { decideRequestAction } from "@/app/actions/leader";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { prisma } from "@/lib/prisma";
import { requireLeader } from "@/server/leader-guard";

export default async function RequestsPage() {
  const context = await requireLeader(["LEADER"]);
  const requests = await prisma.clubJoinRequest.findMany({
    where: { clubId: context.current!.clubId, status: "PENDING" },
    include: { user: { select: { nickname: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">가입 신청</h1>
      {requests.length === 0 ? <p className="rounded-2xl bg-white px-4 py-6 text-sm text-muted">대기 중인 신청이 없습니다.</p> : null}
      {requests.map((request) => (
        <article key={request.id} className="rounded-3xl bg-white p-4">
          <p className="font-semibold">{request.user.nickname}</p>
          <p className="text-sm text-muted">{request.message || "메시지 없음"}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <ActionForm action={decideRequestAction}>
              <input type="hidden" name="requestId" value={request.id} />
              <input type="hidden" name="decision" value="approve" />
              <SubmitButton>승인</SubmitButton>
            </ActionForm>
            <ActionForm action={decideRequestAction}>
              <input type="hidden" name="requestId" value={request.id} />
              <input type="hidden" name="decision" value="reject" />
              <SubmitButton variant="secondary">거절</SubmitButton>
            </ActionForm>
          </div>
        </article>
      ))}
    </div>
  );
}
