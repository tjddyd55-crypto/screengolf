import Link from "next/link";
import { StoreMark } from "@/components/store-mark";

export function InvalidLink({
  title,
  body,
  retryHref,
}: {
  title: string;
  body: string;
  retryHref: string;
}) {
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <StoreMark />
      <section className="mt-4 rounded-3xl bg-white p-6">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-3 text-base leading-7">{body}</p>
        <div className="mt-6 space-y-3">
          <Link href={retryHref} className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border border-line font-semibold">
            다시 확인하세요
          </Link>
          <Link href="/" className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-pine font-semibold text-white">
            홈으로
          </Link>
        </div>
      </section>
    </main>
  );
}
