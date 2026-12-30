import {ImageResponse} from "next/og"
export function GET(req:Request){
  const size=new URL(req.url).searchParams.get("size")==="192"?192:512
  return new ImageResponse(<div style={{background:"#143d32",width:"100%",height:"100%",display:"flex",justifyContent:"center",alignItems:"center",fontSize:size*0.42,fontWeight:700,color:"#dbf6b3"}}>G24</div>,{width:size,height:size})
}
