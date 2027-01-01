import Link from "next/link";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { sendSignupCode } from "@/app/actions/auth";
import { StoreMark } from "@/components/store-mark";
import { optionalNext } from "@/lib/utils";
import { getSettings } from "@/server/settings";

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ inviteToken?: string; clubId?: string; next?: string }> }) {
  const settings = await getSettings();
  const query = await searchParams;
  const next = optionalNext(query.next);
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <StoreMark />
      <h1 className="mt-2 text-2xl font-bold">동호회 회원가입</h1>
      <p className="mt-2 text-sm leading-6 text-muted">처음 가입할 때만 문자 인증을 합니다. 인증 뒤에는 로그인 상태가 유지됩니다.</p>
      {!settings.signupsEnabled ? <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm">지금은 신규 가입을 받지 않습니다.</p> : null}
      <ActionForm action={sendSignupCode} className="mt-6 space-y-4">
        {query.inviteToken ? <input type="hidden" name="inviteToken" value={query.inviteToken} /> : null}
        {query.clubId ? <input type="hidden" name="clubId" value={query.clubId} /> : null}
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <Field label="휴대폰 번호">
          <input name="phone" inputMode="tel" autoComplete="tel" required className={controlClass} placeholder="01012345678" data-testid="join-phone" />
        </Field>
        <SubmitButton>인증번호 받기</SubmitButton>
      </ActionForm>
      <Link href={loginHref} className="mt-4 flex min-h-11 items-center justify-center text-base font-semibold text-pine" data-testid="join-to-login">
        이미 가입했다면 로그인
      </Link>
      <div className="mt-4 grid gap-3">
        <Link href="/join?next=/clubs/current" className="ui-card block min-h-16" data-testid="join-to-club">
          <span className="block text-base font-semibold">동호회 가입</span>
          <span className="mt-1 block text-base leading-7 text-muted">등록된 동호회에 가입</span>
        </Link>
        <Link href="/clubs/apply" className="ui-card block min-h-16" data-testid="join-to-apply">
          <span className="block text-base font-semibold">동호회 신청</span>
          <span className="mt-1 block text-base leading-7 text-muted">새로운 동호회 등록 신청</span>
        </Link>
      </div>
    </main>
  );
}
