import {personalAction} from "@/app/actions/personal"
import {ActionForm,SubmitButton,controlClass} from "@/components/action-form"
import {prisma} from "@/lib/prisma"
import {requireAdmin} from "@/server/auth/require-admin"
import {formatKstDateTime} from "@/lib/kst"
import {maskPhone} from "@/lib/phone"
import {formatAuditChange} from "@/lib/audit-view"
import Link from "next/link"

export default async function Personal({searchParams}:{searchParams:Promise<{page?:string;paid?:string;cancelPage?:string}>}){
  await requireAdmin()
  const query=await searchParams
  const page=Math.max(1,Math.min(100000,parseInt(query.page??"1",10)||1))
  const paid=query.paid==="1"
  const rules=await prisma.memberRewardRule.findMany({orderBy:{createdAt:"desc"}})
  const rows=await prisma.memberGrant.findMany({where:{cancelled:false,paidAt:paid?{not:null}:null},include:{rule:true},orderBy:[{createdAt:"desc"},{id:"desc"}],take:31,skip:(page-1)*30})
  const cancelPage=Math.max(1,Math.min(100000,parseInt(query.cancelPage??"1",10)||1))
  const cancellations=paid?await prisma.adminAuditLog.findMany({
    where:{entityType:"MemberGrant",action:"PERSONAL_CANCEL"},
    orderBy:[{createdAt:"desc"},{id:"desc"}],take:11,skip:(cancelPage-1)*10,
    select:{id:true,entityId:true,createdAt:true,metadata:true}
  }):[]
  const grants=paid?await prisma.memberGrant.findMany({
    where:{id:{in:cancellations.map(entry=>entry.entityId??"")}},include:{rule:true}
  }):[]
  const users=await prisma.user.findMany({where:{id:{in:[...rows,...grants].map(r=>r.userId)}},select:{id:true,name:true,phone:true}})
  const url="?paid="+Number(paid)+"&page="
  return <div className="space-y-5">
    <h1 className="text-2xl font-bold">개인 리워드</h1>
    <p>동호회 가입과 관계없이 정상 체크인 횟수로 적립합니다. 새 기준은 다음 체크인부터 적용하며 지난 달성분은 소급 지급하지 않습니다.</p>
    <details className="ui-card"><summary className="min-h-12 cursor-pointer">상품 추가</summary>
      <ActionForm action={personalAction}>
        <input type="hidden" name="mode" value="new"/>
        <label className="block">상품명<input name="name" required maxLength={60} placeholder="골프공 3구" className={controlClass}/></label>
        <div className="grid sm:grid-cols-3 gap-3">
          <label>달성 횟수<input name="target" type="number" min={1} required defaultValue={10} className={controlClass}/></label>
          <label>지급 수량<input name="quantity" type="number" min={1} required defaultValue={1} className={controlClass}/></label>
          <label>단위<input name="unit" required maxLength={8} defaultValue="개" className={controlClass}/></label>
        </div>
        <label className="flex items-center"><input type="checkbox" name="monthly"/>매월 새로 집계</label>
        <label className="flex items-center"><input type="checkbox" name="recurring"/>기준 횟수마다 반복 지급</label>
        <label className="block">적용 시작일<input name="startsOn" type="date" className={controlClass}/></label>
        <label className="block">적용 종료일<input name="endsOn" type="date" className={controlClass}/></label>
        <p>대상은 개인 회원입니다. 새 상품은 사용 중지 상태로 등록되며, 등록 후 다시 사용을 눌러야 지급이 시작됩니다.</p>
        <SubmitButton>상품 등록</SubmitButton>
      </ActionForm>
    </details>
    {rules.map(r=><section key={r.id} className="ui-card">
      <p>{r.active?"사용 중":"사용 중지"} · 개인 · {r.monthly?"월간":"누적"} · {r.target}회 {r.recurring?"마다":"최초 1회"} · {r.name} {r.quantity}{r.unit}{r.startsOn||r.endsOn?` · ${r.startsOn??"시작 없음"}~${r.endsOn??"종료 없음"}`:""}</p>
      <ActionForm action={personalAction}><input type="hidden" name="id" value={r.id}/><input type="hidden" name="mode" value={r.active?"pause":"resume"}/><SubmitButton>{r.active?"사용 중지":"다시 사용"}</SubmitButton></ActionForm>
    </section>)}
    <div className="flex gap-5"><Link className="py-3" href="?paid=0">지급 대기</Link><Link className="py-3" href="?paid=1">지급 이력</Link></div>
    <h2>{paid?"지급 이력":"지급 대기"} · {page}페이지</h2>
    {paid && (cancellations.length>0 || cancelPage>1) && <section className="ui-card space-y-3" id="cancellations">
      <h3 className="font-bold">지급 취소 이력</h3>
      {cancellations.slice(0,10).map(entry=>{
        const grant=grants.find(g=>g.id===entry.entityId)
        const user=users.find(u=>u.id===grant?.userId)
        return <article key={entry.id} className="border-t border-line pt-3">
          <strong>지급 취소 · {formatKstDateTime(entry.createdAt)}</strong>
          <p>{user?user.name+" · "+maskPhone(user.phone):"회원 정보 없음"} · {grant?grant.rule.name+" "+grant.rule.quantity+grant.rule.unit:"상품 정보 없음"}</p>
          <p>{formatAuditChange(entry.metadata, "PERSONAL_CANCEL")}</p>
        </article>
      })}
      {cancelPage>1&&<Link className="inline-block p-3" href={url+page+"&cancelPage="+(cancelPage-1)+"#cancellations"}>이전 취소 내역</Link>}
      {cancellations.length>10&&<Link className="inline-block p-3" href={url+page+"&cancelPage="+(cancelPage+1)+"#cancellations"}>다음 취소 내역</Link>}
    </section>}
    {paid&&<h3>지급 완료 내역</h3>}
    {!rows.length && <p>해당 항목이 없습니다.</p>}
    {rows.slice(0,30).map(r=>{
      const u=users.find(x=>x.id===r.userId)
      return <section key={r.id} className="ui-card">
        <p>{u?u.name+" · "+maskPhone(u.phone):"탈퇴 회원"} · {r.period==="all"?"누적":r.period} {r.milestone}회</p>
        <strong>{r.rule.name} {r.rule.quantity}{r.rule.unit}</strong>
        {r.paidAt?<><p>{formatKstDateTime(r.paidAt)} 지급 완료</p><details><summary className="min-h-12 cursor-pointer py-3">지급 취소</summary>
          <ActionForm action={personalAction}>
            <input type="hidden" name="id" value={r.id}/><input type="hidden" name="mode" value="cancel"/>
            <input type="hidden" name="paidAt" value={r.paidAt.toISOString()}/>
            <label>취소 사유<input className={controlClass} required maxLength={200} name="reason"/></label>
            <SubmitButton>취소 후 지급 대기로 변경</SubmitButton>
          </ActionForm></details></>:u?<ActionForm action={personalAction}>
          <input type="hidden" name="id" value={r.id}/><input type="hidden" name="mode" value="pay"/>
          <SubmitButton>지급 완료</SubmitButton></ActionForm>:null}
      </section>
    })}
    {page>1&&<Link className="p-3" href={url+(page-1)}>이전</Link>}
    {rows.length>30&&<Link className="p-3" href={url+(page+1)}>다음</Link>}
  </div>
}
