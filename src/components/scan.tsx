"use client"
import {useEffect,useRef,useState} from "react"
import {checkinPath} from "@/lib/scan-url"

type Reader = new(options:{formats:string[]})=>{detect:(video:HTMLVideoElement)=>Promise<{rawValue:string}[]>}
export default function Scan(){
  const video=useRef<HTMLVideoElement>(null)
  const [open,setOpen]=useState(false)
  const [hint,setHint]=useState("")
  useEffect(()=>{
    if(!open)return
    let disposed=false, stream:MediaStream|undefined, timer:number|undefined
    const stop=()=>stream?.getTracks().forEach(t=>t.stop())
    const fallback=()=>{stop();if(!disposed){setOpen(false);setHint("휴대폰 기본 카메라로 입구 QR을 스캔해 주세요.")}}
    async function start(){
      const Detector=(window as Window & {BarcodeDetector?:Reader}).BarcodeDetector
      if(!Detector||!video.current)return fallback()
      const detector=new Detector({formats:["qr_code"]})
      const el=video.current
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false})
      if(disposed)return stop()
      el.srcObject=stream
      await el.play()
      async function tick(){
        if(disposed)return
        try{
          const hits=await detector.detect(el)
          if(disposed)return
          for(const hit of hits){
            const path=checkinPath(hit.rawValue,location.origin)
            if(path){stop();location.assign(path);return}
            setHint("이 매장의 QR을 비춰 주세요.")
          }
          timer=window.setTimeout(tick,250)
        }catch{fallback()}
      }
      await tick()
    }
    void start().catch(fallback)
    const hide=()=>{if(document.hidden){stop();setOpen(false)}}
    document.addEventListener("visibilitychange",hide)
    return ()=>{disposed=true;stop();window.clearTimeout(timer);document.removeEventListener("visibilitychange",hide)}
  },[open])
  return <div>{open&&<video ref={video} muted playsInline className="w-full rounded-2xl"/>}
    <button onClick={()=>{setOpen(!open);setHint("")}} className="min-h-14 w-full rounded-2xl bg-pine font-bold text-white">{open?"카메라 닫기":"입구 QR 스캔"}</button>
    <p role="status">{hint}</p></div>
}
