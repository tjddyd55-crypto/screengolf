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
      ["display-units","전광판 전체 보기·송출 관리"],["displays","전광판 연결 기록"],["display-scenes/display-1","1번 화면 설정"],
      ["display-rotation/display-1","1번 자동 순환"],["display-scenes/display-2","2번 화면 설정"],
      ["display-rotation/display-2","2번 자동 순환"],["display-devices","장비 승인 및 상태"],
      ["notices","전광판 공지"],["ranking-history","월별 골프 순위"]
    ]},
    {area:"매장 관리", parent:"회원 관리", title:"앱 회원", items:[["app-members","전체 앱 회원"]]},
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
      ["clubs","신청·승인 및 회원 관리"],["clubs/new","동호회 직접 등록"]
    ]},
    {area:"동호회 관리", title:"QR 및 체크인", items:[
      ["qr","QR 관리"],["checkins","체크인 내역"]
    ]},
    {area:"동호회 관리", title:"체크인 실적", items:[
      ["performance","동호회 실적"],["stats","체크인 통계 및 CSV"]
    ]},
    {area:"동호회 관리", title:"동호회 혜택", items:[
      ["rewards","동호회 리워드"],["personal","회원별 개인 리워드"],
      ["benefits","무료 혜택"],["inventory","음료·과자 재고"]
    ]},
    {area:"동호회 관리", title:"회원 앱 관리", items:[
      ["announcements","앱 공지사항"],["tournaments","대회·순위 관리"]
    ]},
    {area:"관리 설정", title:"서비스 및 기록", items:[["settings","서비스 설정"],["audit","감사 로그"]]}
  )
  if (!store) list.push({area:"관리 설정", title:"회원 및 연결 기록", items:[
    ["app-members","앱 회원"],["displays","전광판 연결 기록"]
  ]})
  return list
}
export const adminPath = (key:string) => key ? "/admin/"+key : "/admin"
export function currentItem(path:string,groups:Section[]){
  return groups.flatMap(g=>g.items).filter(([key])=>path===adminPath(key) || (key && path.startsWith(adminPath(key)+"/"))).sort((a,b)=>b[0].length-a[0].length)[0]
}
