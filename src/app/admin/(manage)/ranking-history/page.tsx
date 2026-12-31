import { redirect } from "next/navigation"
import { requireAdmin } from "@/server/auth/require-admin"
import { canManageStore } from "@/lib/admin/store-access"
import { getRankingSnapshotFromDb, listRankingMonths } from "@/lib/db/ranking-snapshots"
import { formatHandicap } from "@/lib/format-handicap"
import styles from "./history.module.css"

export const dynamic = "force-dynamic"

export default async function RankingHistory({ searchParams }: {
  searchParams: Promise<{ month?: string; top?: string }>
}) {
  const { admin } = await requireAdmin()
  if (!canManageStore(admin.id)) redirect("/admin")
  const query = await searchParams
  const months = listRankingMonths()
  const month = query.month ?? months[0]
  const limit = query.top === "10" ? 10 : 5
  const record = months.includes(month) ? getRankingSnapshotFromDb(month) : null
  const rows = record ? (record.ranking.length >= record.top5.length
    ? record.ranking : record.top5).slice(0, limit) : []
  return <section className={styles.history}>
    <h1>월별 골프 순위</h1>
    <p>매월 말일까지의 골프 순위입니다. 한국 시간 기준으로 다음 달 1일 00시 10분부터 마감 결과를 확인합니다.</p>
    {months.length > 0 && <form>
      <label>기록 월<select name="month" defaultValue={month} key={month}>
        {months.map(key => <option key={key} value={key}>{key.replace("-", "년 ")}월</option>)}
      </select></label>
      <label>순위 범위<select name="top" defaultValue={limit} key={limit}>
        <option value="5">1~5위</option><option value="10">1~10위</option>
      </select></label>
      <button type="submit">조회</button>
    </form>}
    {!record ? <p>저장된 월별 순위가 없습니다.</p> : <article>
      <h2>{record.year}년 {record.month}월 · {record.status === "FINAL" ? "확정" : "잠정"}</h2>
      <p>{record.startDate} ~ {record.endDate}</p>
      {record.status !== "FINAL" && <p>확정 전 기록입니다. 마감 결과와 달라질 수 있습니다.</p>}
      <table><thead><tr><th>순위</th><th>닉네임</th><th>핸디캡</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.rank}>
          <td>{row.rank}위</td><td>{row.nickname}</td><td>{formatHandicap(row.handicap)}</td>
        </tr>)}</tbody>
      </table>
      {rows.length < limit && <p>저장된 {rows.length}명까지 표시합니다.</p>}
      <p>기록 시각 · {new Date(record.finalizedAt ?? record.generatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} (한국 시간)</p>
    </article>}
  </section>
}
