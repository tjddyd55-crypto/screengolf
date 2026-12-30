import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { StoreMark } from "@/components/store-mark";
import { verifySignupCode } from "@/app/actions/auth";
import { fixedTestCode, isTestSmsMode } from "@/lib/env";
import { optionalNext } from "@/lib/utils";

export default async function JoinVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ phone?: string; next?: string; inviteToken?: string; clubId?: string }>;
}) {
  const query = await searchParams;
  const next = optionalNext(query.next);
  const testCode = isTestSmsMode() ? fixedTestCode() : null;
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <StoreMark />
      <h1 className="mt-2 text-2xl font-bold">인증번호 입력</h1>
      <p className="mt-2 text-sm leading-6 text-muted">문자로 받은 6자리를 3분 안에 입력해 주세요. 다시 받으려면 1분 뒤에 요청할 수 있습니다.</p>
      {testCode ? (
        <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-6" data-testid="test-code">
          테스트 운영 인증번호: {testCode}. 운영 환경에서는 이 번호가 나오지 않고 사용할 수도 없습니다.
        </p>
      ) : null}
      <ActionForm action={verifySignupCode} className="mt-6 space-y-4">
        <input type="hidden" name="phone" value={query.phone ?? ""} />
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {query.inviteToken ? <input type="hidden" name="inviteToken" value={query.inviteToken} /> : null}
        {query.clubId ? <input type="hidden" name="clubId" value={query.clubId} /> : null}
        <Field label="인증번호">
          <input name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} className={controlClass} data-testid="join-code" />
        </Field>
        <SubmitButton>인증하기</SubmitButton>
      </ActionForm>
    </main>
  );
}
