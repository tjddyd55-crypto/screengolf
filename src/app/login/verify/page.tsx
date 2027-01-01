import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { StoreMark } from "@/components/store-mark";
import { verifyLoginCode } from "@/app/actions/auth";
import { fixedTestCode, isTestSmsMode } from "@/lib/env";
import { safeNext } from "@/lib/utils";

export default async function LoginVerifyPage({ searchParams }: { searchParams: Promise<{ phone?: string; next?: string }> }) {
  const query = await searchParams;
  const testCode = isTestSmsMode() ? fixedTestCode() : null;
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <StoreMark />
      <h1 className="mt-2 text-2xl font-bold">로그인 인증</h1>
      {testCode ? (
        <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm" data-testid="test-code">
          테스트 운영 인증번호: {testCode}
        </p>
      ) : null}
      <ActionForm action={verifyLoginCode} className="mt-6 space-y-4">
        <input type="hidden" name="phone" value={query.phone ?? ""} />
        <input type="hidden" name="next" value={safeNext(query.next)} />
        <Field label="인증번호">
          <input name="code" inputMode="numeric" required maxLength={6} className={controlClass} data-testid="login-code" />
        </Field>
        <SubmitButton>로그인</SubmitButton>
      </ActionForm>
    </main>
  );
}
