import { redirect } from "next/navigation";
import { formatKstDateTime } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { memberContext } from "@/server/member-context";

export default async function HistoryPage() {
  const context = await memberContext();
  if (!context) redirect("/login");
  const [checkIns, claims] = await Promise.all([
    prisma.checkIn.findMany({ where: { userId: context.user.id }, include: { club: true }, orderBy: { checkedInAt: "desc" }, take: 30 }),
    prisma.benefitClaim.findMany({ where: { userId: context.user.id }, orderBy: { claimedAt: "desc" }, take: 30 }),
  ]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">이용 내역</h1>
      <p className="text-sm text-muted">게임 이용 횟수가 아니라 방문 체크인 기록입니다.</p>
      <section className="rounded-3xl bg-white p-4">
        <h2 className="font-bold">체크인</h2>
        {checkIns.length === 0 ? <p className="mt-2 text-sm text-muted">체크인 기록이 없습니다.</p> : null}
        <ul className="mt-2 space-y-2 text-sm">
          {checkIns.map((row) => (
            <li key={row.id}>
              {row.kstDate} · {row.club?.name ?? "동호회 없음"} · {formatKstDateTime(row.checkedInAt)}
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-3xl bg-white p-4">
        <h2 className="font-bold">무료 혜택</h2>
        {claims.length === 0 ? <p className="mt-2 text-sm text-muted">혜택 사용 기록이 없습니다.</p> : null}
        <ul className="mt-2 space-y-2 text-sm">
          {claims.map((row) => (
            <li key={row.id}>
              {row.kstDate} · {row.itemName}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
