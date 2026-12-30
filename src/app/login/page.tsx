import Link from "next/link";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { sendLoginCode } from "@/app/actions/auth";
import { StoreMark } from "@/components/store-mark";
import { optionalNext, safeNext } from "@/lib/utils";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  const query = await searchParams;
  const next = optionalNext(query.next);
  const joinHref = next ? `/join?next=${encodeURIComponent(next)}` : "/join";
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <StoreMark />
      <h1 className="mt-2 text-2xl font-bold">로그인</h1>
      <p className="mt-2 text-sm leading-6 text-muted">가입할 때 인증한 휴대폰 번호로 다시 확인합니다. 세션이 유지되는 동안에는 다시 묻지 않습니다.</p>
      {query.reason === "expired" ? <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm">로그인이 만료되었습니다. 다시 인증해 주세요.</p> : null}
      <ActionForm action={sendLoginCode} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={safeNext(query.next)} />
        <Field label="휴대폰 번호">
          <input name="phone" inputMode="tel" required className={controlClass} data-testid="login-phone" />
        </Field>
        <SubmitButton>인증번호 받기</SubmitButton>
      </ActionForm>
      <Link href={joinHref} className="mt-4 flex min-h-11 items-center justify-center text-base font-semibold text-pine">
        처음이라면 가입
      </Link>
      <div className="mt-4 grid gap-3">
        <Link href="/join?next=/clubs/current" className="ui-card block min-h-16" data-testid="login-to-join">
          <span className="block text-base font-semibold">동호회 가입</span>
          <span className="mt-1 block text-base leading-7 text-muted">등록된 동호회에 가입</span>
        </Link>
        <Link href="/clubs/apply" className="ui-card block min-h-16" data-testid="login-to-apply">
          <span className="block text-base font-semibold">동호회 신청</span>
          <span className="mt-1 block text-base leading-7 text-muted">새로운 동호회 등록 신청</span>
        </Link>
      </div>
    </main>
  );
}
