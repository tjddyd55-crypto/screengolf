export type Section = {
  area: "공통" | "매장 관리" | "동호회 관리" | "관리 설정"
  parent?: "회원 관리"
  title: string
  items: [string,string][]
}

export function sections(store:boolean):Section[] {
  const list: Section[] = [
    {area:"공통", title:"홈", items:[["","대시보드"]]}
  ]
  if (store) list.push(
    {area:"매장 관리", title:"전광판", items:[
      ["display-units","송출 관리"],["display-scenes/display-1","1번 화면 설정"],
      ["display-rotation/display-1","1번 자동 순환"],["display-scenes/display-2","2번 화면 설정"],
      ["display-rotation/display-2","2번 자동 순환"],["display-devices","장비 승인 및 상태"],
      ["notices","매장 공지"],["ranking-history","월별 골프 순위"]
    ]},
    {area:"매장 관리", parent:"회원 관리", title:"정액회원", items:[
      ["members","정액회원 목록"],["plan-types","요금제"],
      ["members/expiry-sms","만기 자동문자 설정"],["members/expiry-sms/planned","발송 예정"],
      ["members/expiry-sms/history","만기 문자 이력"]
    ]},
    {area:"매장 관리", parent:"회원 관리", title:"문자 보내기", items:[
      ["sms","일반 문자 발송"],["google-contacts","휴대폰 연락처 동기화"],["sms/compose","문자 작성"],["sms/cart","발송 대상"],
      ["sms/groups","문자 그룹"],["sms/scheduled","예약 문자"],["sms/history","발송 이력"]
    ]}
  )
  list.push(
    {area:"동호회 관리", title:"동호회 및 회원", items:[
      ["clubs","동호회 신청·승인 및 목록"],["clubs/new","동호회 직접 등록"],["app-members","앱 회원 (일반·동호회)"]
    ]},
    {area:"동호회 관리", title:"QR 및 체크인", items:[
      ["qr","QR 관리"],["checkins","체크인 내역"],["displays","전광판 연결 기록"]
    ]},
    {area:"동호회 관리", title:"체크인 실적", items:[
      ["performance","동호회 실적"],["stats","체크인 통계 및 CSV"]
    ]},
    {area:"동호회 관리", title:"체크인 기준 상품 지급", items:[
      ["rewards","동호회 상품 설정·지급"],["personal","개인 상품 설정·지급"],
      ["benefits","무료 혜택"],["inventory","음료·과자 재고"]
    ]},
    {area:"동호회 관리", title:"공지 및 대회", items:[
      ["announcements","회원 공지"],["tournaments","동호회 대회"]
    ]},
    {area:"관리 설정", title:"서비스 및 기록", items:[["settings","서비스 설정"],["audit","감사 로그"]]}
  )
  return list
}
export const adminPath = (key:string) => key ? "/admin/"+key : "/admin"
export function currentItem(path:string,groups:Section[]){
  return groups.flatMap(g=>g.items).filter(([key])=>path===adminPath(key) || (key && path.startsWith(adminPath(key)+"/"))).sort((a,b)=>b[0].length-a[0].length)[0]
}
