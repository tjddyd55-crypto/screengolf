"use client";
import { useState } from "react";
export function CopyLink({ url }: { url: string }) {
  const [status, setStatus] = useState("");
  return <div className="space-y-2">
    <a href={url} className="block min-h-11 break-all text-base leading-7 text-pine">{url}</a>
    <button type="button" className="min-h-12 rounded-2xl border border-line px-4 text-base font-semibold" onClick={async () => {
      try { await navigator.clipboard.writeText(url); setStatus("초대 링크를 복사했습니다."); }
      catch { setStatus("위 링크를 선택해 복사해 주세요."); }
    }}>초대 링크 복사</button>
    <p role="status" className="text-base">{status}</p>
  </div>;
}
