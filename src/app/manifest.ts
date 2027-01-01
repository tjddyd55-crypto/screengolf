import type {MetadataRoute} from "next"
import {STORE_NAME} from "@/lib/brand"
export default function manifest():MetadataRoute.Manifest{
  return {name:STORE_NAME,short_name:"가자 골프",lang:"ko",id:"/dashboard",start_url:"/",scope:"/",display:"standalone",
    theme_color:"#143d32",background_color:"#f4f1ec",
    icons:[192,512].map(n=>({src:"/membership-icon?size="+n,sizes:n+"x"+n,type:"image/png"}))}
}
