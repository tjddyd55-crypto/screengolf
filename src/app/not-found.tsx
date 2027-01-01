import Link from "next/link";
import { StoreMark } from "@/components/store-mark";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <StoreMark />
      <section className="mt-4 rounded-3xl bg-white p-6">
        <h1 className="text-2xl font-bold">페이지를 찾을 수 없습니다</h1>
        <p className="mt-3 text-base leading-7">주소가 바뀌었거나 없는 화면입니다.</p>
        <Link href="/" className="mt-6 flex min-h-12 w-full items-center justify-center rounded-2xl bg-pine text-base font-semibold text-white">
          홈으로
        </Link>
      </section>
    </main>
  );
}
