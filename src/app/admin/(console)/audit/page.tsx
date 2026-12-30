import Link from "next/link";
import { AUDIT_ACTION_LABEL, AUDIT_PAGE_SIZE, auditSubject, formatAuditChange } from "@/lib/audit-view";
import { formatKstDateTime, kstDayRange } from "@/lib/kst";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/require-admin";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function dateKey(value: string | undefined): string | undefined {
  return value && DATE_KEY.test(value) ? value : undefined;
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireAdmin();
  const query = await searchParams;
  const action = query.action && AUDIT_ACTION_LABEL[query.action] ? query.action : undefined;
  const from = dateKey(query.from);
  const to = dateKey(query.to);
  const page = Math.max(1, Number(query.page) || 1);
  let createdAt: { gte: Date; lt: Date } | undefined;
  if (from || to) {
    const startKey = (from && to && from > to ? to : from) ?? to!;
    const endKey = (from && to && from > to ? from : to) ?? from!;
    createdAt = { gte: kstDayRange(startKey).start, lt: kstDayRange(endKey).end };
  }
  const where = { action, createdAt };
  const [rows, total] = await Promise.all([
    prisma.adminAuditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      include: { admin: { select: { name: true } } },
    }),
    prisma.adminAuditLog.count({ where }),
  ]);
  const clubIds = [...new Set(rows.flatMap((row) => (row.entityType === "Club" && row.entityId ? [row.entityId] : [])))];
  const clubNames = new Map(
    clubIds.length === 0
      ? []
      : (await prisma.club.findMany({ where: { id: { in: clubIds } }, select: { id: true, name: true } })).map((club) => [club.id, club.name] as const),
  );
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const queryOf = (nextPage: number) => {
    const params = new URLSearchParams();
    if (action) params.set("action", action);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    params.set("page", String(nextPage));
    return `/admin/audit?${params.toString()}`;
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">감사 로그</h1>
      <p className="text-base leading-7 text-muted">읽기 전용입니다. 전화번호는 가리고, 비밀번호와 토큰은 보여 주지 않습니다. 시각은 한국 시간입니다.</p>
      <form className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-2">
        <label className="text-base">
          행위
          <select name="action" defaultValue={action ?? ""} className="mt-1 min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base">
            <option value="">전체</option>
            {Object.entries(AUDIT_ACTION_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-base">
            시작
            <input type="date" name="from" defaultValue={from ?? ""} className="mt-1 min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base" />
            <span className="mt-1 block text-sm text-muted">예: 2026-11-10</span>
          </label>
          <label className="text-base">
            끝
            <input type="date" name="to" defaultValue={to ?? ""} className="mt-1 min-h-12 w-full min-w-0 rounded-2xl border border-line px-3 text-base" />
            <span className="mt-1 block text-sm text-muted">예: 2026-11-10</span>
          </label>
        </div>
        <button className="min-h-12 rounded-2xl bg-pine text-base font-semibold text-white lg:col-span-2">조회</button>
      </form>
      <ul className="space-y-3">
        {rows.map((row) => {
          const detail = formatAuditChange(row.metadata, row.action);
          return (
            <li key={row.id} className="rounded-3xl bg-white p-4 text-base leading-7">
              <p className="font-semibold">{formatKstDateTime(row.createdAt)}</p>
              <p>행위자 {row.admin?.name ?? "알 수 없음"}</p>
              <p>행위 {AUDIT_ACTION_LABEL[row.action] ?? "기타 기록"}</p>
              <p>대상 {auditSubject(row.entityType, row.metadata, row.entityId ? clubNames.get(row.entityId) : null)}</p>
              {detail ? <p className="text-muted">{detail}</p> : null}
            </li>
          );
        })}
      </ul>
      {rows.length === 0 ? <p className="text-base text-muted">조건에 맞는 기록이 없습니다.</p> : null}
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={queryOf(page - 1)} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-line text-base">
            이전
          </Link>
        ) : null}
        <p className="flex min-h-12 flex-1 items-center justify-center text-base">{page} / {pages}</p>
        {page < pages ? (
          <Link href={queryOf(page + 1)} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-line text-base">
            다음
          </Link>
        ) : null}
      </div>
    </div>
  );
}
