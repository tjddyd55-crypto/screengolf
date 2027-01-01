import {describe,expect,it} from "vitest"
import {sections,adminPath,currentItem} from "../menu"
import {canManageStore} from "../store-access"
import {milestone} from "../milestones"
import {checkinPath} from "../../scan-url"
import {existsSync} from "node:fs"

describe("통합 매장",()=>{
  it("모든 메뉴는 고유한 페이지로 이동",()=>{
    const items=sections(true).flatMap(g=>g.items)
    expect(new Set(items.map(([k])=>k)).size).toBe(items.length)
    for(const [k] of items){
      const file=k.replace(/display-[12]$/,"[unitCode]")
      expect(["(manage)","(console)"].some(group=>existsSync("src/app/admin/"+group+"/"+file+"/page.tsx")),k).toBe(true)
      expect(currentItem(adminPath(k),sections(true))?.[0]).toBe(k)
    }
  })
  it("동호회 관리자에게 정액회원·연락처·문자 비공개",()=>{
    for(const k of ["members","google-contacts","sms","display-devices"]) expect(currentItem(adminPath(k),sections(false))).toBeUndefined()
    expect(canManageStore("admin","")).toBe(false)
    expect(canManageStore("adm","admin")).toBe(false)
    expect(canManageStore("admin","abc, admin ")).toBe(true)
  })
  it("매장 업무와 동호회 업무를 분리하고 하위 경로를 정확히 선택",()=>{
    const groups=sections(true)
    const area=(key:string)=>groups.find(g=>g.items.some(([k])=>k===key))?.area
    for(const k of ["members","app-members","displays","sms","members/expiry-sms","display-units"]) expect(area(k)).toBe("매장 관리")
    for(const k of ["clubs","checkins","stats","benefits","performance","rewards","personal","qr"]) expect(area(k)).toBe("동호회 관리")
    const memberGroups=groups.filter(g=>g.parent==="회원 관리")
    expect(memberGroups.map(g=>g.title)).toEqual(["앱 회원","정액회원","문자 보내기"])
    expect(memberGroups[1].items.map(([k])=>k)).toEqual(["members","plan-types","members/expiry-sms","members/expiry-sms/planned","members/expiry-sms/history"])
    expect(memberGroups[2].items.map(([k])=>k)).toEqual(["sms","google-contacts","sms/compose","sms/cart","sms/groups","sms/scheduled","sms/history"])
    expect(sections(false).some(g=>g.area==="매장 관리")).toBe(false)
    expect(currentItem("/admin/members/expiry-sms/history",groups)?.[0]).toBe("members/expiry-sms/history")
    expect(currentItem("/admin/clubs/123",groups)?.[0]).toBe("clubs")
  })
  it("한 번 지급과 반복 지급 구분",()=>{
    expect(milestone(0,10,true)).toEqual({due:false,left:10})
    expect(milestone(9,10,true).left).toBe(1)
    expect(milestone(10,10,false).due).toBe(true)
    expect(milestone(20,10,false).due).toBe(false)
    expect(milestone(20,10,true)).toEqual({due:true,left:10})
    expect(()=>milestone(5,0,true)).toThrow()
  })
  it("QR은 같은 매장 체크인 주소만 허용",()=>{
    const host="https://store.example"
    expect(checkinPath(host+"/checkin?t=a%2Bb&next=bad",host)).toBe("/checkin?t=a%2Bb")
    for(const path of ["bad","https://other.example/checkin?t=a",host+"/admin?t=b",host+"/checkin"])expect(checkinPath(path,host)).toBeNull()
  })
})
