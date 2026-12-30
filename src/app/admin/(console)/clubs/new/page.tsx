import Link from "next/link";
import { requireAdmin } from "@/server/auth/require-admin";
import { createAdminClub } from "@/app/actions/admin-clubs";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";

export default async function AdminNewClubPage() {
  await requireAdmin();
  return <div className="mx-auto max-w-2xl space-y-4">
    <h1 className="text-2xl font-bold">동호회 등록</h1>
    <p className="text-base leading-7 text-muted">신청 승인 없이 바로 등록합니다. 대표자가 아직 회원이 아니어도 등록할 수 있으며, 가입 후 회장으로 지정할 수 있습니다.</p>
    <ActionForm action={createAdminClub} className="ui-card space-y-4">
      <Field label="동호회명"><input name="name" required minLength={2} maxLength={40} className={controlClass} /></Field>
      <Field label="대표자 이름"><input name="representativeName" required minLength={2} maxLength={30} className={controlClass} /></Field>
      <Field label="대표자 연락처 (선택)"><input name="contactInfo" inputMode="tel" maxLength={30} className={controlClass} /></Field>
      <Field label="동호회 소개 (선택)"><textarea name="description" maxLength={1000} className={`${controlClass} min-h-28 py-3`} /></Field>
      <p className="text-base leading-7">등록만으로 무료 혜택이 열리지는 않습니다. 활성 인증 회원 5명부터 이용할 수 있습니다.</p>
      <SubmitButton>동호회 등록</SubmitButton>
      <Link href="/admin/clubs" className="flex min-h-12 items-center justify-center text-base font-semibold">취소</Link>
    </ActionForm>
  </div>;
}
