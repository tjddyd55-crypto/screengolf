"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  ["/leader/members", "회원"],
  ["/leader/requests", "가입 요청"],
  ["/leader/invites", "초대"],
  ["/leader/notices", "공지"],
  ["/leader/meetings", "일정"],
  ["/leader/tournaments", "대회"],
  ["/leader/checkins", "체크인"],
  ["/leader/info", "정보 수정"],
];

export function LeaderNav() {
  const pathname = usePathname();
  return (
    <nav className="mb-4 flex flex-wrap gap-2" aria-label="동호회장 메뉴">
      {TABS.map(([href, label]) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-12 items-center rounded-full px-4 text-base font-semibold ${active ? "bg-pine text-white" : "bg-white text-ink"}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
