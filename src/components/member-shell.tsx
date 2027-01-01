"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {STORE_NAME} from "@/lib/brand";
import "./member-theme.css";

const tabs = [
 ["/dashboard","홈","M3 10l9-8 9 8v11h-7v-7h-4v7H3z"],
 ["/clubs/current","동호회","M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M1 21v-2a7 5 0 0 1 14 0v2M16 4q7 3 0 7M17 14q6 1 5 7"],
 ["/checkin","체크인","M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M3 12h18"],
 ["/benefits","혜택","M2 9h20v4H2zM4 13v8h16v-8M12 9v12M12 9Q2 8 6 4q4-3 6 5Q22 8 18 4q-4-3-6 5"],
 ["/mypage","내 정보","M17 7a5 5 0 1 1-10 0 5 5 0 1 1 10 0M3 22a9 8 0 0 1 18 0"]
] as const;

export function MemberShell({active,children}:{active:boolean;children:React.ReactNode}){
 const path=usePathname();
 return <div className="member-app"><div className="mx-auto max-w-lg">
  <header className="flex items-center gap-2 bg-white p-4 font-bold border-b border-line">
    <svg aria-hidden width="34" height="34" viewBox="0 0 34 34"><rect width="34" height="34" rx="10" fill="#007c57"/><path d="M11 26V8l14 5-14 5M8 26h10" stroke="white" strokeWidth="2" fill="none"/></svg>
    {STORE_NAME}
  </header>
  <div className="px-4 pt-4 pb-[calc(7rem+env(safe-area-inset-bottom))]">{children}</div>
  <nav className="fixed inset-x-0 bottom-0 z-20 flex mx-auto max-w-lg pb-[env(safe-area-inset-bottom)] border-t border-line bg-white" aria-label="회원 메뉴">
   {tabs.filter(([href])=>active || (href!=="/checkin" && href!=="/benefits")).map(([href,label,d])=>
    <Link key={href} href={href} aria-current={path===href || (href==="/clubs/current" && path.startsWith("/clubs/")) || path.startsWith(href+"/")?"page":undefined}
      className="flex flex-1 flex-col items-center justify-center min-h-[72px] gap-1 text-sm font-semibold text-muted aria-[current=page]:text-pine">
     <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>{label}
    </Link>)}
  </nav>
 </div></div>
}
