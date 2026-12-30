"use client";

import { StoreMark } from "@/components/store-mark";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <StoreMark />
      <section className="mt-4 rounded-3xl bg-white p-6">
        <h1 className="text-2xl font-bold">화면을 불러오지 못했습니다</h1>
        <p className="mt-3 text-base leading-7">잠시 후 다시 시도해 주세요.</p>
        <button type="button" onClick={reset} className="mt-6 min-h-12 w-full rounded-2xl bg-pine text-base font-semibold text-white">
          다시 시도
        </button>
      </section>
    </main>
  );
}
