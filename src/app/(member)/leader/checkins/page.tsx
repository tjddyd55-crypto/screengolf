import { kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { requireLeader } from "@/server/leader-guard";

export default async function LeaderCheckinsPage() {
  const context = await requireLeader();
  const month = kstMonthKey();
  const rows = await prisma.checkIn.findMany({
    where: { clubId: context.current!.clubId, kstDate: { startsWith: month } },
    include: { user: { select: { nickname: true } } },
    orderBy: { checkedInAt: "desc" },
  });
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">이번 달 체크인 {rows.length}회</h1>
      <p className="text-sm text-muted">같은 회원의 같은 날짜 중복 스캔은 횟수에 들어가지 않습니다.</p>
      <ul className="space-y-2 text-sm">
        {rows.map((row) => (
          <li key={row.id} className="rounded-2xl bg-white px-4 py-3">
            {row.kstDate} · {row.user.nickname}
          </li>
        ))}
      </ul>
      {rows.length === 0 ? <p className="text-sm text-muted">이번 달 체크인이 없습니다.</p> : null}
    </div>
  );
}
