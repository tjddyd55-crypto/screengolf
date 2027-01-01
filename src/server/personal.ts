import "server-only"
import type { Prisma } from "@prisma/client"
import { milestone } from "@/lib/admin/milestones"
import { operationalCheckInWhere } from "./performance"

export async function adjustPersonal(tx:Prisma.TransactionClient,userId:string,date:string,cancel=false){
  const month=date.slice(0,7)
  for(const period of ["all",month]){
    const count=await tx.checkIn.count({where:operationalCheckInWhere({userId,...(period==="all"?{}:{kstDate:{startsWith:period}})})})
    if(cancel){
      await tx.memberGrant.updateMany({where:{userId,period,milestone:{gt:count},paidAt:null},data:{cancelled:true}})
      continue
    }
    const rules=await tx.memberRewardRule.findMany({where:{active:true,monthly:period!=="all"}})
    for(const rule of rules){
      if(rule.startsOn && date<rule.startsOn)continue
      if(rule.endsOn && date>rule.endsOn)continue
      if(!milestone(count,rule.target,rule.recurring).due)continue
      const key={ruleId:rule.id,userId,period,milestone:count}
      await tx.memberGrant.upsert({where:{ruleId_userId_period_milestone:key},create:key,update:{cancelled:false}})
    }
  }
}
