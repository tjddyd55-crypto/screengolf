import { StoreMark } from "@/components/store-mark";

export default function Loading() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <StoreMark />
      <p className="mt-4 rounded-3xl bg-white px-5 py-8 text-center text-base">불러오는 중입니다.</p>
    </main>
  );
}
