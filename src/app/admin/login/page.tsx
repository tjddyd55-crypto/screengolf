import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { submitAdminLogin } from "@/app/actions/auth";
import { StoreMark } from "@/components/store-mark";

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ bootstrapped?: string }> }) {
  const query = await searchParams;
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <StoreMark />
      <h1 className="mt-2 text-2xl font-bold">관리자 로그인</h1>
      <p className="mt-2 text-sm leading-6 text-muted">회원 가입으로는 관리자 계정이 만들어지지 않습니다.</p>
      {query.bootstrapped ? <p className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm">초기 관리자를 만들었습니다. 로그인해 주세요.</p> : null}
      <ActionForm action={submitAdminLogin} className="mt-6 space-y-4">
        <Field label="아이디"><input name="username" autoComplete="username" required className={controlClass} /></Field>
        <Field label="비밀번호"><input name="password" type="password" autoComplete="current-password" required className={controlClass} /></Field>
        <SubmitButton>로그인</SubmitButton>
      </ActionForm>
    </main>
  );
}
