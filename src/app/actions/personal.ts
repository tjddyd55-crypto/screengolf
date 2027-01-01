"use server"
import {revalidatePath} from "next/cache"
import type {ActionState} from "@/lib/labels"
import {prisma,isUniqueViolation} from "@/lib/prisma"
import {requireAdmin} from "@/server/auth/require-admin"
import {canManageStore} from "@/lib/admin/store-access"
import {matchedPass} from "@/server/store-link"

export async function updatePass(_:ActionState, data:FormData):Promise<ActionState>{
  const {admin}=await requireAdmin()
  if(!canManageStore(admin.id)) return {error:"매장 관리자만 연결할 수 있습니다."}
  const userId=String(data.get("userId"))
  const storeMemberId=Number(data.get("pass"))
  const unlink=data.get("unlink")==="1"
  const user=await prisma.user.findUnique({where:{id:userId}})
  if(!user||!Number.isSafeInteger(storeMemberId)||storeMemberId<1)return {error:"회원 정보를 확인해 주세요."}
  if(!unlink&&(user.status!=="ACTIVE"||user.isDemo||user.isTest||user.deletionRequestedAt||!matchedPass(user,storeMemberId)))return {error:"활성 회원의 이름과 인증된 휴대폰 번호가 모두 일치해야 합니다."}
  try{
    await prisma.$transaction(async tx=>{
      if(unlink)await tx.storeMemberLink.deleteMany({where:{userId,storeMemberId}})
      else await tx.storeMemberLink.create({data:{userId,storeMemberId,approvedBy:admin.id}})
      await tx.adminAuditLog.create({data:{adminId:admin.id,action:unlink?"PASS_UNLINK":"PASS_LINK",entityType:"User",entityId:userId,metadata:{storeMemberId}}})
    })
  }catch(e){if(isUniqueViolation(e))return {error:"이미 연결된 회원입니다."};throw e}
  revalidatePath("/admin/app-members/"+userId)
  return {ok:unlink?"연결을 해제했습니다.":"정액권을 연결했습니다."}
}

export async function personalAction(_:ActionState,d:FormData):Promise<ActionState>{
  const {admin}=await requireAdmin()
  const id=String(d.get("id")??"")
  const mode=d.get("mode")
  const name=String(d.get("name")??"").trim(), unit=String(d.get("unit")??"").trim()
  const quantity=Number(d.get("quantity")), target=Number(d.get("target"))
  if(mode==="new"&&(!name||name.length>60||!unit||unit.length>8||![quantity,target].every(x=>Number.isInteger(x)&&x>0&&x<=10000)))return {error:"상품명, 단위와 양의 정수 수량·횟수를 확인해 주세요."}
  const changed=await prisma.$transaction(async tx=>{
    let key=id
    if(mode==="new"){
      const startsOn=String(d.get("startsOn")??"").trim()||null
      const endsOn=String(d.get("endsOn")??"").trim()||null
      const row=await tx.memberRewardRule.create({data:{name,unit,target,quantity,monthly:d.has("monthly"),recurring:d.has("recurring"),startsOn,endsOn,active:false}})
      key=row.id
    }else if(mode==="pause"||mode==="resume"){
      await tx.memberRewardRule.update({where:{id},data:{active:mode==="resume"}})
    }else if(mode==="pay"){
      const result=await tx.memberGrant.updateMany({where:{id,paidAt:null,cancelled:false},data:{paidAt:new Date(),paidBy:admin.id}})
      if(!result.count)return false
    }else if(mode==="cancel"){
      const reason=String(d.get("reason")??"").trim()
      const paidAt=new Date(String(d.get("paidAt")??""))
      if(!reason||reason.length>200||!Number.isFinite(paidAt.getTime()))return false
      const grant=await tx.memberGrant.findFirst({where:{id,paidAt,cancelled:false}})
      if(!grant)return false
      const result=await tx.memberGrant.updateMany({where:{id,paidAt,cancelled:false},data:{paidAt:null,paidBy:null}})
      if(!result.count)return false
      await tx.adminAuditLog.create({data:{adminId:admin.id,action:"PERSONAL_CANCEL",entityType:"MemberGrant",entityId:id,metadata:{reason,paidAt:paidAt.toISOString(),paidBy:grant.paidBy}}})
      return true
    }else return false
    await tx.adminAuditLog.create({data:{adminId:admin.id,action:"PERSONAL_"+String(mode).toUpperCase(),entityType:mode==="pay"?"MemberGrant":"MemberRewardRule",entityId:key}})
    return true
  })
  revalidatePath("/admin/personal")
  revalidatePath("/dashboard")
  return changed?{ok:"저장했습니다."}:{error:"처리 상태 또는 취소 사유를 확인해 주세요."}
}
