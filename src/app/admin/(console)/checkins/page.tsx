import { Pager, LIST_PAGE_SIZE, listPage } from "@/components/pager";
import { NoticeCard } from "@/components/notice-card";
import { StatusBadge } from "@/components/status-badge";
import { formatKstDateTime } from "@/lib/kst";
import { maskPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/require-admin";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { cancelCheckInAction } from "@/app/actions/rewards";

export default async function AdminCheckinsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const q = query.q?.trim();
  const page = listPage(query.page);
  const where = q ? { user: { nickname: { contains: q } } } : {};
  const [rows, total] = await Promise.all([
    prisma.checkIn.findMany({
      where,
      include: { user: { select: { nickname: true, phone: true, status: true } }, club: { select: { name: true } } },
      orderBy: { checkedInAt: "desc" },
      skip: (page - 1) * LIST_PAGE_SIZE,
      take: LIST_PAGE_SIZE,
    }),
    prisma.checkIn.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  const href = (nextPage: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    params.set("page", String(nextPage));
    return `/admin/checkins?${params.toString()}`;
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">방문 체크인</h1>
      <form>
        <input name="q" defaultValue={query.q} placeholder="닉네임" className="min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base" />
      </form>
      <ul className="space-y-2 md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="rounded-3xl bg-white p-4 text-base">
            <span className="flex items-center justify-between gap-2">
              <span className="font-semibold">{row.user.nickname}</span>
              <StatusBadge kind="user" value={row.user.status} />
            </span>
            <span className="mt-1 block text-muted">{maskPhone(row.user.phone)}</span>
            <span className="mt-1 block">{row.club?.name ?? "동호회 없음"}</span>
            <span className="mt-1 block text-muted">{formatKstDateTime(row.checkedInAt)}</span>
            {row.cancelledAt ? <span className="mt-1 block text-danger">취소됨 · {row.cancelReason}</span> : (
              <ActionForm action={cancelCheckInAction} className="mt-2 space-y-2">
                <input type="hidden" name="checkInId" value={row.id} />
                <Field label="정정 사유"><input name="reason" required className={controlClass} /></Field>
                <SubmitButton variant="danger">체크인 취소</SubmitButton>
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-base">
          <thead>
            <tr className="text-muted">
              <th className="px-3 py-2 font-medium">이름</th>
              <th className="px-3 py-2 font-medium">상태</th>
              <th className="px-3 py-2 font-medium">전화</th>
              <th className="px-3 py-2 font-medium">동호회</th>
              <th className="px-3 py-2 font-medium">시각</th>
              <th className="px-3 py-2 font-medium">정정</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-line bg-white">
                <td className="px-3 py-3 font-semibold">{row.user.nickname}</td>
                <td className="px-3 py-3"><StatusBadge kind="user" value={row.user.status} /></td>
                <td className="px-3 py-3">{maskPhone(row.user.phone)}</td>
                <td className="px-3 py-3">{row.club?.name ?? "동호회 없음"}</td>
                <td className="px-3 py-3">{formatKstDateTime(row.checkedInAt)}</td>
                <td className="px-3 py-3">
                  {row.cancelledAt ? <span className="text-danger">취소됨 · {row.cancelReason}</span> : (
                    <ActionForm action={cancelCheckInAction} className="space-y-2">
                      <input type="hidden" name="checkInId" value={row.id} />
                      <input name="reason" required placeholder="정정 사유" className={controlClass} />
                      <SubmitButton variant="danger">체크인 취소</SubmitButton>
                    </ActionForm>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? <NoticeCard title="체크인 기록이 없습니다" /> : null}
      <Pager page={page} pages={pages} href={href} />
    </div>
  );
}
