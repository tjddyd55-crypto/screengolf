export function milestone(count:number,target:number,recurring:boolean) {
  if(!Number.isSafeInteger(target)||target<1||!Number.isSafeInteger(count)||count<0) throw Error("체크인 횟수를 확인하세요.")
  const due = count===target || (recurring && count>0 && count%target===0)
  const left = recurring ? target-count%target : Math.max(0,target-count)
  return {due,left}
}
