import Link from "next/link";

export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  return (
    <div className="flex gap-2">
      {page > 1 ? (
        <Link href={href(page - 1)} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-line bg-white text-base font-semibold">
          이전
        </Link>
      ) : (
        <span className="flex-1" />
      )}
      <p className="flex min-h-12 flex-1 items-center justify-center text-base">
        {page} / {pages}
      </p>
      {page < pages ? (
        <Link href={href(page + 1)} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-line bg-white text-base font-semibold">
          다음
        </Link>
      ) : (
        <span className="flex-1" />
      )}
    </div>
  );
}

export function listPage(value: string | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export const LIST_PAGE_SIZE = 25;
