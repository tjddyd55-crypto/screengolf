import { redirect } from "next/navigation";
import Link from "next/link";
import { ClubPathCards } from "@/components/club-path-cards";
import { StoreMark } from "@/components/store-mark";
import { memberContext } from "@/server/member-context";

export default async function JoinDonePage() {
  const context = await memberContext();
  if (!context) redirect("/login");
  return (
    <main className="ui-page">
      <StoreMark />
      <div>
        <h1 className="ui-title">가입이 완료되었습니다</h1>
        <p className="ui-lead">{context.user.name}님, 동호회를 선택해 주세요.</p>
      </div>
      <ClubPathCards />
      <Link href="/dashboard" className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-line bg-white text-base font-semibold">
        홈으로 가기
      </Link>
    </main>
  );
}
