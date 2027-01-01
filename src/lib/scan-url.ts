export function checkinPath(raw:string,origin:string){
  try{
    const u=new URL(raw)
    const token=u.searchParams.get("t")
    if(u.origin!==origin||u.pathname!=="/checkin"||!token||u.username||u.password)return null
    return "/checkin?t="+encodeURIComponent(token)
  }catch{return null}
}
