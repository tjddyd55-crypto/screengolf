"use client";

import { useState } from "react";

export function CopyMessage({ message }: { message: string }) {
  const [status, setStatus] = useState("");
  return (
    <section className="ui-card space-y-3" data-testid="approval-message">
      <h2 className="text-lg font-bold">운영진 승인 안내</h2>
      <p className="break-words text-base leading-7">{message}</p>
      <p className="text-sm leading-6 text-muted">관리자가 직접 안내해 주세요. 문자는 자동으로 발송하지 않습니다.</p>
      <button type="button" className="min-h-12 w-full rounded-2xl border border-line px-4 text-base font-semibold" onClick={async () => {
        try {
          await navigator.clipboard.writeText(message);
          setStatus("안내 문구를 복사했습니다.");
        } catch {
          setStatus("복사하지 못했습니다. 위 안내 문구를 선택해 복사해 주세요.");
        }
      }}>안내 문구 복사</button>
      <p role="status" className="text-base">{status}</p>
    </section>
  );
}
