"use client";

import { useState } from "react";

const ALT = "일산 가자 24시 스크린 골프 이용 요금표. 평일과 주말의 시간대별 정상가와 할인가, 포섬과 연습 안내가 적혀 있습니다.";
const ZOOM_WIDTH = 1600;

export function PricingSheet() {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid="pricing-image">
      <button type="button" onClick={() => setOpen(true)} className="block w-full rounded-2xl text-left" aria-label="이용 요금표 크게 보기">
        {/* eslint-disable-next-line @next/next/no-img-element -- Static store pricing sheet must keep native zoom sizing. */}
        <img src="/images/pricing-2026.jpg" alt={ALT} className="mx-auto h-auto w-full max-w-3xl rounded-2xl border border-line" />
      </button>
      <p className="ui-note">표를 누르면 크게 볼 수 있습니다.</p>
      {open ? (
        <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-ink/80 p-4" role="dialog" aria-modal="true" aria-label="이용 요금표">
          <div className="min-h-0 flex-1 overflow-auto" data-testid="pricing-zoom">
            {/* eslint-disable-next-line @next/next/no-img-element -- Zoomed pricing sheet is measured at a fixed 1600px width. */}
            <img src="/images/pricing-2026.jpg" alt={ALT} width={ZOOM_WIDTH} data-testid="pricing-zoom-image" className="h-auto max-w-none" style={{ width: ZOOM_WIDTH }} />
          </div>
          <p className="mt-2 text-center text-sm leading-6 text-white">표를 밀어 글자를 확인하세요.</p>
          <button type="button" onClick={() => setOpen(false)} className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-white text-base font-semibold">
            닫기
          </button>
        </div>
      ) : null}
    </div>
  );
}
