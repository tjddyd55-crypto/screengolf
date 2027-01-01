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
  const areas = Array.from(new Set(groups.map(g=>g.area)))
  const active = groups.find(g=>g.items.some(([key])=>key===current?.[0]))
  const links=<nav key={pathname} aria-label="관리자 메뉴">
    <Link href="/admin" aria-current={pathname==="/admin"?"page":undefined}>대시보드</Link>
    {areas.filter(area=>area!=="공통").map(area=>
      <section key={area}>
        <h2>{area}</h2>
        {groups.filter(g=>g.area===area).map((group,i,siblings)=>
          <section key={group.title}>
          {group.parent && siblings[i-1]?.parent!==group.parent && <h3>{group.parent}</h3>}
          <details className={styles.group}
            open={active===group || (pathname==="/admin" && group.title===(store?"전광판":"동호회 및 회원"))}>
            <summary>{group.title}</summary>
            {group.items.map(([key,label])=><Link key={key} href={adminPath(key)} prefetch={false}
              aria-current={current?.[0]===key?"page":undefined}>{label}</Link>)}
            {store && group.title==="전광판" && <>
              <a target="_blank" rel="noopener" href="/store/monthly-ranking-display">1번 전광판 전체 화면 ↗</a>
              <a target="_blank" rel="noopener" href="/store/monthly-ranking-display-2">2번 전광판 전체 화면 ↗</a>
            </>}
          </details>
          </section>)}
      </section>)}
    <form action={logoutAdmin}><button>로그아웃</button></form>
  </nav>
  return <div className={styles.shell}>
    <aside className={styles.rail}>
      <Link href="/admin" className={styles.brand}>{STORE_NAME}</Link>
      <div className={styles.user}>{name} · {store?"통합 관리자":"동호회 관리자"}</div>
      <details className={styles.mobile} key={pathname}><summary>{current?.[1]??"관리자"} · 전체 메뉴</summary>{links}</details>
      <div className={styles.desktop}>{links}</div>
    </aside>
    <main className={styles.content}>{children}</main>
  </div>
}
