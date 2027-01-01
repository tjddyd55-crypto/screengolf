export function ClubHero({title,label,count,mine}:{title:string;label:string;count?:number;mine?:number}){
 return <section className="club-hero">
  <div className="flex items-center justify-between">
   <div><p className="text-sm text-emerald-100">{label}</p><h1 className="text-2xl font-bold">{title}</h1></div>
   <svg aria-hidden className="shrink-0 w-24" viewBox="0 0 110 85">
    <path fill="#43ad7b" d="M0 80Q71 60 110 38V80"/>
    <ellipse cx="60" cy="70" rx="46" ry="11" fill="#9cda8f"/>
    <ellipse cx="58" cy="70" rx="7" ry="2" fill="#105d45"/>
    <path stroke="white" strokeWidth="2" d="M58 70V4"/><path d="M59 4l32 10-32 11" fill="#ffcf54"/><circle cx="36" cy="68" r="4" fill="white"/>
   </svg>
  </div>
  {count!==undefined && <div className="grid grid-cols-2 mt-3 pt-3 border-t border-white/30 text-sm">
   <div>동호회 체크인 횟수<br/><strong className="text-2xl">{count}</strong> 회</div>
   <div className="border-l border-white/30 pl-4">내 체크인 횟수<br/><strong className="text-2xl">{mine}</strong> 회</div>
  </div>}
 </section>
}
