import { kstDateString } from "@/lib/kst";
import { milestone } from "@/lib/admin/milestones";
import { prisma } from "@/lib/prisma";
import { operationalCheckInWhere } from "@/server/performance";

export async function MemberProgress({ userId,myCheckins }: { userId:string;myCheckins:number }) {
  const today=kstDateString();
  const [total,rules,grants]=await Promise.all([
    prisma.checkIn.count({where:operationalCheckInWhere({userId})}),
    prisma.memberRewardRule.findMany({where:{active:true},orderBy:{target:"asc"}}),
    prisma.memberGrant.findMany({where:{userId,cancelled:false},include:{rule:true},orderBy:[{paidAt:{sort:"desc",nulls:"first"}},{createdAt:"desc"}]})
  ]);
  return (
      <section className="ui-card space-y-3">
        <h2 className="text-xl font-bold">내 체크인 리워드</h2>
        {rules.filter((rule: {startsOn?:string|null; endsOn?:string|null; active:boolean})=>(!rule.startsOn || rule.startsOn<=today) && (!rule.endsOn || rule.endsOn>=today)).map(rule=>{
          const count=rule.monthly?myCheckins:total;
          const {left,due}=milestone(count,rule.target,rule.recurring);
          return <div key={rule.id} className="space-y-2"><b className="text-pine">{due ? rule.target : rule.target-left} / {rule.target}회</b><p>{rule.name} {rule.quantity}{rule.unit} · {rule.monthly?"월간":"누적"} {rule.target}회 {rule.recurring?"마다":""}</p>
            <progress aria-label={rule.name} className="w-full" value={due ? rule.target : rule.target-left} max={rule.target}/>
            <p>{!due && left?left+"회 남음":"목표 도달"}</p></div>
        })}
        <p>개인 누적 체크인 {total}회</p><details><summary className="min-h-12">내 상품 · 지급 대기 {grants.filter(g=>!g.paidAt).length}건</summary>
          {grants.map(g=><p key={g.id}>{g.rule.name} {g.rule.quantity}{g.rule.unit} · {g.milestone}회 · {g.paidAt?"지급 완료":"지급 대기"}</p>)}
        </details>
      </section>
  );
}
