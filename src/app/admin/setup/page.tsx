import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { StoreMark } from "@/components/store-mark";

export const dynamic = "force-dynamic";
import { submitAdminBootstrap } from "@/app/actions/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/server/settings";

export default async function AdminSetupPage() {
  const settings = await getSettings();
  const count = await prisma.adminUser.count();
  const closed = settings.adminBootstrapCompleted || count > 0;
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <StoreMark />
      <h1 className="mt-2 text-2xl font-bold">관리자 최초 설정</h1>
      {closed ? (
        <p className="mt-4 rounded-2xl bg-white px-4 py-4 text-sm leading-6">초기화가 이미 끝났습니다. 이 화면에서는 관리자를 더 만들 수 없습니다.</p>
      ) : (
        <ActionForm action={submitAdminBootstrap} className="mt-6 space-y-4">
          <Field label="초기화 토큰"><input name="token" required className={controlClass} /></Field>
          <Field label="아이디"><input name="username" required className={controlClass} /></Field>
          <Field label="비밀번호"><input name="password" type="password" required className={controlClass} /></Field>
          <Field label="이름"><input name="name" required className={controlClass} /></Field>
          <SubmitButton>관리자 만들기</SubmitButton>
        </ActionForm>
      )}
    </main>
  );
}
