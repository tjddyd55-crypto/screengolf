import { redirect } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { canOperateClub } from "@/server/club-access";
import { memberContext } from "@/server/member-context";
import { benefitGate } from "@/server/clubs";
import { kstMonthKey } from "@/lib/kst";
import { prisma } from "@/lib/prisma";

export default async function LeaderHomePage() {
  const context = await memberContext();
  if (!context?.current || !canOperateClub(context.current)) redirect("/dashboard");
  const gate = await benefitGate(context.current.clubId);
  const month = await prisma.checkIn.count({ where: { clubId: context.current.clubId, kstDate: { startsWith: kstMonthKey() } } });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-2xl font-bold">{context.current.club.name}</h1>
        <StatusBadge kind="club" value={context.current.club.status} />
      </div>
      <section className="rounded-3xl bg-white p-5 text-base leading-7">
        <p className="text-2xl font-bold">
          {gate.activeCount}명 <span className="text-base font-medium text-muted">/ 필요 {gate.min}명</span>
        </p>
        <p className="mt-2">이번 달 체크인 {month}회</p>
        <p>{gate.reason}</p>
      </section>
    </div>
  );
}
