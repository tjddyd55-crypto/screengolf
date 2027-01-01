import Link from "next/link";
import { STORE_NAME } from "@/lib/brand";
import { BenefitHighlight } from "@/components/benefit-highlight";
import { PricingSheet } from "@/components/pricing-sheet";
import { getMemberSession } from "@/server/auth/session";

const LOGGED_OUT = [
  { href: "/login", title: "로그인", body: "이미 가입한 회원", testId: "home-login" },
  { href: "/login?next=/clubs/current", title: "동호회 가입", body: "등록된 동호회에 가입", testId: "home-join" },
  { href: "/clubs/apply", title: "동호회 신청", body: "새로운 동호회 등록 신청", testId: "home-apply" },
] as const;

const LOGGED_IN = [
  { href: "/dashboard", title: "내 화면", body: "회원 홈으로 이동합니다", testId: "home-login" },
  { href: "/clubs/current", title: "동호회 가입", body: "등록된 동호회에 가입", testId: "home-join" },
  { href: "/clubs/apply", title: "동호회 신청", body: "새로운 동호회 등록 신청", testId: "home-apply" },
] as const;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ withdrawn?: string; deleted?: string }> }) {
  const query = await searchParams;
  const session = await getMemberSession();
  const entries = session ? LOGGED_IN : LOGGED_OUT;
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col gap-4 px-5 py-8 lg:max-w-3xl">
      <h1 className="text-3xl font-bold leading-tight">{STORE_NAME}</h1>
      <p className="text-base leading-7 text-muted">일반 회원도 가입할 수 있어요. QR 체크인과 리워드는 동호회 회원 전용입니다.</p>
      <details className="ui-card"><summary className="min-h-12 cursor-pointer">홈 화면에 멤버십 추가하기</summary><p>안드로이드는 브라우저 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택하세요. 아이폰은 Safari에서 공유 버튼을 누른 후 홈 화면에 추가를 선택하세요.</p></details>
      {query.withdrawn ? <p className="ui-card text-base leading-7">탈퇴가 완료되었습니다. 기록은 법정 보존 범위에서 남을 수 있습니다.</p> : null}
      {query.deleted ? <p className="ui-card text-base leading-7">개인정보 삭제 요청이 반영되었습니다.</p> : null}
      <nav className="grid gap-4" aria-label="시작">
        {entries.map((entry) => (
          <Link key={entry.testId} href={entry.href} data-testid={entry.testId} className="ui-card flex min-h-24 flex-col justify-center">
            <span className="text-xl font-bold">{entry.title}</span>
            <span className="mt-2 text-base leading-7 text-muted">{entry.body}</span>
          </Link>
        ))}
      </nav>
      <BenefitHighlight />
      <section className="space-y-4" data-testid="pricing">
        <h2 className="text-lg font-bold">이용요금</h2>
        <PricingSheet />
        <div className="grid gap-4 sm:grid-cols-2" data-testid="ticket-cards">
          <article className="ui-card">
            <h3 className="text-lg font-bold">10회 이용권</h3>
            <p className="mt-3 text-2xl font-bold text-pine">120,000원</p>
            <p className="ui-note">1회당 12,000원</p>
          </article>
          <article className="ui-card">
            <h3 className="text-lg font-bold">심야 무제한 이용권</h3>
            <p className="mt-3 text-2xl font-bold text-pine">120,000원</p>
            <p className="ui-note">23:00 ~ 06:00</p>
          </article>
        </div>
      </section>
      <div className="grid gap-2">
        <Link href="/terms" className="flex min-h-11 items-center text-base font-semibold">이용약관</Link>
        <Link href="/privacy" className="flex min-h-11 items-center text-base font-semibold">개인정보 처리방침</Link>
      </div>
    </main>
  );
}
