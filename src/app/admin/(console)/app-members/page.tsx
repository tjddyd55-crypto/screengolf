import Link from "next/link";
import { Pager, LIST_PAGE_SIZE, listPage } from "@/components/pager";
import { NoticeCard } from "@/components/notice-card";
import { StatusBadge } from "@/components/status-badge";
import { maskPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function AdminMembersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const status = ["ACTIVE", "SUSPENDED", "WITHDRAWN"].includes(query.status ?? "") ? query.status : undefined;
  const q = query.q?.trim();
  const page = listPage(query.page);
  const digits = q?.replace(/\D/g, "") ?? "";
  const where = {
    status: status as "ACTIVE" | "SUSPENDED" | "WITHDRAWN" | undefined,
    OR: q
      ? [
          { name: { contains: q } },
          { nickname: { contains: q } },
          ...(digits ? [{ phone: { contains: digits } }] : []),
        ]
      : undefined,
  };
  const [members, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * LIST_PAGE_SIZE,
      take: LIST_PAGE_SIZE,
      include: { memberships: { where: { status: "ACTIVE" }, include: { club: { select: { name: true } } } } },
    }),
    prisma.user.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  const href = (nextPage: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    params.set("page", String(nextPage));
    return `/admin/app-members?${params.toString()}`;
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">앱 회원</h1>
      <form className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-3">
        <input name="q" defaultValue={query.q} placeholder="이름, 닉네임, 번호" className="min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base" />
        <select name="status" defaultValue={query.status ?? ""} className="min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base">
          <option value="">전체</option>
          <option value="ACTIVE">활성</option>
          <option value="SUSPENDED">정지</option>
          <option value="WITHDRAWN">탈퇴</option>
        </select>
        <button type="submit" className="min-h-12 w-full rounded-2xl bg-pine text-base font-semibold text-white">검색</button>
      </form>
      <ul className="space-y-2 md:hidden">
        {members.map((member) => (
          <li key={member.id}>
            <Link href={`/admin/app-members/${member.id}`} className="block min-h-12 rounded-3xl bg-white p-4">
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-base font-semibold">{member.nickname}</span>
                <StatusBadge kind="user" value={member.status} />
              </span>
              <span className="mt-1 block text-base text-muted">{maskPhone(member.phone)}</span>
              <span className="mt-1 block truncate text-base">{member.memberships.map((item) => item.club.name).join(" · ") || "동호회 없음"}</span>
            </Link>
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
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.id} className="border-t border-line bg-white">
                <td className="px-3 py-3">
                  <Link href={`/admin/app-members/${member.id}`} className="inline-flex min-h-11 items-center font-semibold">{member.nickname}</Link>
                </td>
                <td className="px-3 py-3"><StatusBadge kind="user" value={member.status} /></td>
                <td className="px-3 py-3">{maskPhone(member.phone)}</td>
                <td className="px-3 py-3">{member.memberships.map((item) => item.club.name).join(" · ") || "동호회 없음"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {members.length === 0 ? <NoticeCard title="회원이 없습니다" /> : null}
      <Pager page={page} pages={pages} href={href} />
    </div>
  );
}
