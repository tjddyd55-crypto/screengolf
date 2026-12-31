import Link from "next/link";
import { STORE_NAME } from "@/lib/brand";

const TABS: { href: string; label: string; testId?: string }[] = [
  { href: "/dashboard", label: "홈" },
  { href: "/clubs/current", label: "동호회" },
  { href: "/clubs/apply", label: "동호회 신청", testId: "tab-apply" },
  { href: "/checkin", label: "체크인" },
  { href: "/history", label: "내역" },
  { href: "/mypage", label: "내 정보" },
];

export function MemberShell({
  userName,
  clubName,
  children,
}: {
  userName: string;
  clubName: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto min-h-screen w-full max-w-lg">
      <header className="px-4 pb-2 pt-5">
        <p className="text-base font-semibold text-pine">{STORE_NAME}</p>
        <div className="mt-1 flex items-end justify-between gap-3">
          <h1 className="text-xl font-bold">{userName}</h1>
          <p className="max-w-[55%] truncate text-right text-base text-muted">{clubName}</p>
        </div>
      </header>
      <div className="px-4 pb-[calc(7rem+env(safe-area-inset-bottom))]">{children}</div>
      <nav className="fixed inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)] z-20 border-t border-line bg-white" aria-label="회원 메뉴">
        <ul className="mx-auto grid max-w-lg grid-cols-3 sm:grid-cols-6">
          {TABS.map((tab) => (
            <li key={tab.href}>
              <Link
                href={tab.href}
                data-testid={tab.testId}
                className="flex min-h-12 items-center justify-center px-0.5 text-center text-sm font-semibold leading-4 tracking-tight whitespace-nowrap text-ink"
              >
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
