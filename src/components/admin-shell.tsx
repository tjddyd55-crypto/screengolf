"use client"
import Link from "next/link"
import {usePathname} from "next/navigation"
import {logoutAdmin} from "@/app/actions/auth"
import {STORE_NAME} from "@/lib/brand"
import {adminPath,sections,currentItem} from "@/lib/admin/menu"
import styles from "./admin-shell.module.css"

export function AdminShell({name,store,children}:{name:string;store:boolean;children:React.ReactNode}){
  const pathname=usePathname()
  const groups=sections(store)
  const current=currentItem(pathname,groups)
  const links=<nav aria-label="관리자 메뉴">{groups.map(group=>
    <section key={group.title}><h2>{group.title}</h2>
      {group.items.map(([key,label])=><Link key={key} href={adminPath(key)} prefetch={false}
        aria-current={current?.[0]===key?"page":undefined}>{label}</Link>)}
    </section>)}
    {store && <section><h2>전체 화면 보기</h2>
      <a target="_blank" rel="noopener" href="/store/monthly-ranking-display">1번 전광판 ↗</a>
      <a target="_blank" rel="noopener" href="/store/monthly-ranking-display-2">2번 전광판 ↗</a>
    </section>}
    <form action={logoutAdmin}><button>로그아웃</button></form>
  </nav>
  return <div className={styles.shell}>
    <aside className={styles.rail}>
      <Link href="/admin" className={styles.brand}>{STORE_NAME}</Link>
      <div className={styles.user}>{name} · {store?"통합 관리자":"동호회 관리자"}</div>
      <details key={pathname}><summary>{current?.[1]??"관리자"} · 전체 메뉴</summary>{links}</details>
      <div className={styles.desktop}>{links}</div>
    </aside>
    <main className={styles.content}>{children}</main>
  </div>
}
