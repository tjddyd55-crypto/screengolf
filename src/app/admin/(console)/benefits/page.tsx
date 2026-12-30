import { Pager, LIST_PAGE_SIZE, listPage } from "@/components/pager";
import { NoticeCard } from "@/components/notice-card";
import { StatusBadge } from "@/components/status-badge";
import { formatKstDateTime } from "@/lib/kst";
import { maskPhone } from "@/lib/phone";
import { won } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/server/settings";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function AdminBenefitsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const page = listPage(query.page);
  const settings = await getSettings();
  const [claims, total, costRows] = await Promise.all([
    prisma.benefitClaim.findMany({
      include: { user: { select: { nickname: true, phone: true, status: true } } },
      orderBy: { claimedAt: "desc" },
      skip: (page - 1) * LIST_PAGE_SIZE,
      take: LIST_PAGE_SIZE,
    }),
    prisma.benefitClaim.count(),
    prisma.benefitClaim.aggregate({ _sum: { unitCost: true } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  const clubIds = [...new Set(claims.map((claim) => claim.clubId).filter((id): id is string => Boolean(id)))];
  const clubs = clubIds.length === 0 ? [] : await prisma.club.findMany({ where: { id: { in: clubIds } }, select: { id: true, name: true } });
  const clubName = new Map(clubs.map((club) => [club.id, club.name]));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">무료 혜택</h1>
      <p className="text-base">
        {settings.benefitEnabled ? "활성" : "중지"} · 하루 {settings.dailyBenefitLimit}개 · 원가 합계 {won(costRows._sum.unitCost ?? 0)}
      </p>
      <ul className="space-y-2 md:hidden">
        {claims.map((claim) => (
          <li key={claim.id} className="rounded-3xl bg-white p-4 text-base">
            <span className="flex items-center justify-between gap-2">
              <span className="font-semibold">{claim.user.nickname}</span>
              <StatusBadge kind="user" value={claim.user.status} />
            </span>
            <span className="mt-1 block text-muted">{maskPhone(claim.user.phone)}</span>
            <span className="mt-1 block">{(claim.clubId && clubName.get(claim.clubId)) || "동호회 없음"} · {claim.itemName}</span>
            <span className="mt-1 block text-muted">{formatKstDateTime(claim.claimedAt)} · {won(claim.unitCost)}</span>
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
              <th className="px-3 py-2 font-medium">항목</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((claim) => (
              <tr key={claim.id} className="border-t border-line bg-white">
                <td className="px-3 py-3 font-semibold">{claim.user.nickname}</td>
                <td className="px-3 py-3"><StatusBadge kind="user" value={claim.user.status} /></td>
                <td className="px-3 py-3">{maskPhone(claim.user.phone)}</td>
                <td className="px-3 py-3">{(claim.clubId && clubName.get(claim.clubId)) || "동호회 없음"}</td>
                <td className="px-3 py-3">{claim.itemName} · {won(claim.unitCost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {claims.length === 0 ? <NoticeCard title="사용 기록이 없습니다" /> : null}
      <Pager page={page} pages={pages} href={(nextPage) => `/admin/benefits?page=${nextPage}`} />
    </div>
  );
}
