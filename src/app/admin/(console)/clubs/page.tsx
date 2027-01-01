import Link from "next/link";
import type { ClubStatus, Prisma } from "@prisma/client";
import { NoticeCard } from "@/components/notice-card";
import { CLUB_STATUS_LABEL } from "@/server/clubs";
import { formatKstDate } from "@/lib/kst";
import { sanitizeAuditText } from "@/lib/audit-view";
import { maskPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/server/settings";
import { requireAdmin } from "@/server/auth/require-admin";

const VIEWS = [
  { id: "all", label: "전체 동호회" },
  { id: "new", label: "신규 신청" },
  { id: "waiting", label: "혜택 대기" },
  { id: "active", label: "활성 동호회" },
  { id: "closed", label: "보류·거절" },
  { id: "inactive", label: "비활성" },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

function viewOf(value: string | undefined): ViewId {
  return VIEWS.some((view) => view.id === value) ? (value as ViewId) : "all";
}

export default async function AdminClubsPage({ searchParams }: { searchParams: Promise<{ q?: string; view?: string; status?: string; page?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const view = viewOf(query.view);
  const search = (query.q ?? "").trim().slice(0, 80);
  const where: Prisma.ClubWhereInput = search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { representativeName: { contains: search, mode: "insensitive" } }] } : {};
  if (view === "new") where.status = "PENDING";
  if (view === "waiting" || view === "active") where.status = "ACTIVE";
  if (view === "closed") where.status = { in: ["HOLD", "REJECTED"] satisfies ClubStatus[] };
  if (view === "inactive") where.status = "SUSPENDED";
  if (query.status && Object.hasOwn(CLUB_STATUS_LABEL, query.status)) where.AND = [{ status: query.status as ClubStatus }];
  const clubs = await prisma.club.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });
  const [settings, activeRows] = await Promise.all([
    getSettings(),
    clubs.length === 0
      ? Promise.resolve([])
      : prisma.clubMember.groupBy({
          by: ["clubId"],
          where: { status: "ACTIVE", user: { status: "ACTIVE" }, clubId: { in: clubs.map((club) => club.id) } },
          _count: { _all: true },
        }),
  ]);
  const activeCount = new Map(activeRows.map((row) => [row.clubId, row._count._all]));
  const visible = clubs.filter((club) => {
    const count = activeCount.get(club.id) ?? 0;
    if (view === "waiting") return count < settings.minClubMembers;
    if (view === "active") return count >= settings.minClubMembers;
    return true;
  });
  const pages = Math.max(1, Math.ceil(visible.length / 20));
  const page = Math.min(pages, Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1));
  const rows = visible.slice((page - 1) * 20, page * 20);
  const pageHref = (next: number) => { const params = new URLSearchParams(); if (search) params.set("q", search); if (view !== "all") params.set("view", view); if (query.status) params.set("status", query.status); params.set("page", String(next)); return `/admin/clubs?${params}`; };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">동호회 관리</h1>
        <Link href="/admin/clubs/new" className="inline-flex min-h-12 items-center rounded-2xl bg-pine px-4 text-base font-semibold text-white">+ 동호회 등록</Link>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="동호회 구분">
        {VIEWS.map((item) => {
          const params = new URLSearchParams();
          if (search) params.set("q", search);
          if (query.status) params.set("status", query.status);
          if (item.id !== "all") params.set("view", item.id);
          const href = params.size ? `/admin/clubs?${params.toString()}` : "/admin/clubs";
          const on = view === item.id;
          return (
            <Link key={item.id} href={href} className={`inline-flex min-h-11 items-center rounded-full px-3 text-base font-semibold ${on ? "bg-pine text-white" : "bg-white"}`}>
              {item.label}
            </Link>
          );
        })}
      </nav>
      {view === "waiting" ? <p className="text-base leading-7 text-muted">승인된 동호회 가운데 인증 회원이 {settings.minClubMembers}명 미만입니다. 무료 혜택은 아직 열리지 않습니다.</p> : null}
      <form className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_160px_auto]">
        {view !== "all" ? <input type="hidden" name="view" value={view} /> : null}
        <input name="q" aria-label="동호회·대표자 검색" defaultValue={search} placeholder="동호회·대표자 검색" className="min-h-12 w-full min-w-0 rounded-2xl border border-line px-4 text-base" />
        <select aria-label="상태 필터" name="status" defaultValue={query.status ?? ""} className="min-h-12 w-full min-w-0 rounded-2xl border border-line bg-white px-3 text-base">
          <option value="">전체 상태</option>
          {Object.entries(CLUB_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{value === "SUSPENDED" ? "비활성 (운영 정지)" : label}</option>)}
        </select>
        <button className="min-h-12 w-full rounded-2xl bg-pine px-4 text-base font-semibold text-white lg:w-auto">검색</button>
      </form>
      <p className="text-base text-muted">검색 결과 {visible.length}개</p>
      <table className="block w-full lg:table lg:table-fixed" data-testid="admin-applications">
        <caption className="sr-only">동호회 목록</caption>
        <thead className="hidden lg:table-header-group"><tr className="text-left text-sm text-muted">
          <th className="w-[25%] px-3 py-3">동호회명</th><th className="w-[19%] px-3 py-3">대표자</th><th className="w-[15%] px-3 py-3">상태</th><th className="w-[12%] px-3 py-3">인증 회원</th><th className="w-[17%] px-3 py-3">등록일</th><th className="px-3 py-3">관리</th>
        </tr></thead>
        <tbody className="block space-y-2 lg:table-row-group lg:space-y-0">
          {rows.map(club => <tr key={club.id} className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-2xl bg-white p-4 text-sm lg:table-row lg:rounded-none lg:border-b lg:border-line lg:p-0" data-testid="admin-club-row">
            <td className="col-span-2 min-w-0 break-words lg:table-cell lg:px-3 lg:py-3"><Link href={`/admin/clubs/${club.id}`} className="inline-flex min-h-11 items-center break-all text-base font-bold">{sanitizeAuditText(club.name)}</Link></td>
            <td className="min-w-0 break-words lg:table-cell lg:px-3 lg:py-3">{sanitizeAuditText(club.representativeName) || "미입력"}<span className="mt-1 block text-muted">{club.contactInfo ? maskPhone(club.contactInfo) : "연락처 없음"}</span></td>
            <td className="lg:table-cell lg:px-3 lg:py-3">{club.status === "SUSPENDED" ? "비활성 (운영 정지)" : CLUB_STATUS_LABEL[club.status]}</td>
            <td className="lg:table-cell lg:px-3 lg:py-3"><span className="lg:hidden">인증 회원 </span>{activeCount.get(club.id) ?? 0}명</td>
            <td className="break-words lg:table-cell lg:px-3 lg:py-3"><span className="lg:hidden">등록일 </span>{formatKstDate(club.createdAt)}</td>
            <td className="col-span-2 lg:table-cell lg:px-3 lg:py-3"><Link href={`/admin/clubs/${club.id}`} className="flex min-h-11 items-center font-semibold text-pine">상세 관리</Link></td>
          </tr>)}
        </tbody>
      </table>
      {pages > 1 ? <nav aria-label="목록 페이지" className="flex flex-wrap items-center gap-4 text-base"><span>{page} / {pages}</span>{page > 1 ? <Link href={pageHref(page - 1)} className="flex min-h-12 items-center">이전</Link> : null}{page < pages ? <Link href={pageHref(page + 1)} className="flex min-h-12 items-center">다음</Link> : null}</nav> : null}
      {visible.length === 0 ? <NoticeCard title="조건에 맞는 동호회가 없습니다" /> : null}
    </div>
  );
}
