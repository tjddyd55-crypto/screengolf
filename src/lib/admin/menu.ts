export type Section = { title: string; items: [string,string][] }
export function sections(store:boolean):Section[] {
  const list: Section[] = [
    {title:"매장", items:[["","대시보드"],["app-members","앱 회원"],["clubs","동호회"],["clubs/new","동호회 등록"]]},
    {title:"방문 및 혜택",items:[["qr","QR 관리"],["checkins","체크인 내역"],["performance","동호회 실적"],["personal","개인 리워드"],["rewards","동호회 리워드"],["benefits","무료 혜택"],["stats","통계 및 CSV"]]},
    {title:"소식 및 대회",items:[["announcements","회원 공지"],["tournaments","동호회 대회"]]},
    {title:"설정",items:[["displays","전광판 연결 기록"],["inventory","기존 음료·과자 재고"],["settings","서비스 설정"],["audit","감사 로그"]]}
  ]
  if (store) {
    list[0].items.splice(1,0,["members","정액회원"],["plan-types","요금제"],["google-contacts","고객 연락처"])
    list.splice(2,0,
      {title:"전광판",items:[["display-units","송출 관리"],["ranking-history","월별 골프 순위"],["display-devices","장비 승인 및 상태"],["display-scenes/display-1","1번 화면 설정"],["display-scenes/display-2","2번 화면 설정"],["display-rotation/display-1","1번 자동 순환"],["display-rotation/display-2","2번 자동 순환"],["notices","매장 공지"]]},
      {title:"문자",items:[["members/expiry-sms","만기 자동문자"],["members/expiry-sms/planned","발송 예정"],["members/expiry-sms/history","만기 발송 내역"],["sms","문자 관리"],["sms/compose","문자 작성"],["sms/cart","발송 대상"],["sms/groups","문자 그룹"],["sms/scheduled","예약 문자"],["sms/history","문자 이력"]]})
  }
  return list
}
export const adminPath = (key:string) => key ? "/admin/"+key : "/admin"
export function currentItem(path:string,groups:Section[]){
  return groups.flatMap(g=>g.items).filter(([key])=>path===adminPath(key) || (key && path.startsWith(adminPath(key)+"/"))).sort((a,b)=>b[0].length-a[0].length)[0]
}
