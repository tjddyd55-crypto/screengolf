import Link from "next/link";
import { STORE_NAME } from "@/lib/brand";
import { submitClubApplication } from "@/app/actions/member";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { formatPhone } from "@/lib/phone";
import { getMemberSession } from "@/server/auth/session";

export default async function ApplyClubPage({ searchParams }: { searchParams: Promise<{ received?: string }> }) {
  const session = await getMemberSession();
  const user = session?.user;
  const query = await searchParams;
  if (query.received === "1") {
    return (
      <main className="mx-auto w-full max-w-lg space-y-4 px-5 py-8">
        <Link href="/" className="flex min-h-12 items-center text-base font-bold">{STORE_NAME}</Link>
        <section className="ui-card space-y-4" data-testid="apply-done">
          <h1 className="ui-title">새로운 동호회 신청하기</h1>
          <p className="text-lg font-bold leading-8">동호회 신청이 접수되었습니다. 관리자 확인 후 등록이 진행됩니다.</p>
          <p className="text-base leading-7">승인 안내를 받으면 신청하신 번호로 회원가입하고 이용해 주세요.</p>
        </section>
      </main>
    );
  }
  return (
    <main className="mx-auto w-full max-w-lg space-y-4 px-5 py-8">
      <Link href="/" className="flex min-h-12 items-center text-base font-bold">{STORE_NAME}</Link>
      <div>
        <h1 className="ui-title">새로운 동호회 신청하기</h1>
        <p className="ui-lead">가입·로그인 없이 신청할 수 있습니다. 무료 혜택은 승인 후 인증 회원 5명부터 열립니다.</p>
      </div>
      <ActionForm action={submitClubApplication} className="ui-card flex flex-col gap-4">
        <div className="hidden" aria-hidden="true">
          <label>웹사이트<input name="website" tabIndex={-1} autoComplete="off" /></label>
        </div>
        <Field label="동호회명">
          <input name="name" required maxLength={40} className={controlClass} />
        </Field>
        <Field label="운영진 이름">
          <input name="representativeName" required maxLength={30} defaultValue={user?.name ?? ""} className={controlClass} />
        </Field>
        <Field label="연락처">
          <input name="contactPhone" required inputMode="tel" autoComplete="tel" defaultValue={user ? formatPhone(user.phone) : ""} className={controlClass} />
        </Field>
        <p className="ui-note">승인 후 이 번호로 인증 가입하면 동호회 운영 메뉴를 이용할 수 있습니다. 계정의 인증 번호는 변경되지 않습니다.</p>
        <details className="rounded-2xl border border-line px-4">
          <summary className="flex min-h-12 cursor-pointer list-none items-center text-base font-semibold">추가 정보</summary>
          <div className="flex flex-col gap-4 pb-4">
            <Field label="짧은 소개">
              <textarea name="description" maxLength={300} className={`${controlClass} min-h-24 whitespace-normal py-3`} />
            </Field>
            <Field label="주 활동 요일">
              <input name="primaryDays" maxLength={40} className={controlClass} placeholder="화, 목" />
            </Field>
            <Field label="주 활동 시간">
              <input name="regularMeeting" maxLength={40} className={controlClass} placeholder="매주 화요일 19:00" />
            </Field>
          </div>
        </details>
        <SubmitButton>동호회 신청하기</SubmitButton>
      </ActionForm>
    </main>
  );
}
