import "server-only"
import {normalizeKrMobile,validateKrMobileDigits} from "@/lib/phone"
import {getMemberById} from "@/lib/db/store-members"
import {prisma} from "@/lib/prisma"

export function matchedPass(user:{phone:string;phoneVerifiedAt:Date|null;name:string},id:number) {
  if(!user.phoneVerifiedAt || validateKrMobileDigits(normalizeKrMobile(user.phone))) return null
  const pass=getMemberById(id)
  if(!pass?.is_active || pass.name.trim()!==user.name.trim() || normalizeKrMobile(pass.phone??"")!==normalizeKrMobile(user.phone)) return null
  return {name:pass.plan_name??pass.plan_type,expires:pass.expires_at}
}
export async function linkedPass(user:{id:string;phone:string;phoneVerifiedAt:Date|null;name:string}){
  const row=await prisma.storeMemberLink.findUnique({where:{userId:user.id}})
  return row ? matchedPass(user,row.storeMemberId) : null
}
