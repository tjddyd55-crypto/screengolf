import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutMember } from "@/app/actions/auth";
import { submitAnonymize, submitProfileUpdate, submitWithdraw } from "@/app/actions/member";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { ROLE_LABEL, USER_STATUS_LABEL } from "@/lib/labels";
import { maskPhone } from "@/lib/phone";
import { canOperateClub } from "@/server/club-access";
import { memberContext } from "@/server/member-context";

export default async function MyPage() {
  const context = await memberContext();
  if (!context) redirect("/login");
  const manager = context.memberships.some((item) => canOperateClub(item));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">내 정보</h1>
      <section className="rounded-3xl bg-white p-4 text-sm leading-6">
        <p>{context.user.name}</p>
        <p>닉네임 {context.user.nickname}</p>
        <p>휴대폰 {maskPhone(context.user.phone)}</p>
        <p>상태 {USER_STATUS_LABEL[context.user.status]}</p>
      </section>
      <ActionForm action={submitProfileUpdate} className="rounded-3xl bg-white p-4 space-y-3">
        <h2 className="font-bold">회원정보 수정</h2>
        <Field label="이름"><input name="name" defaultValue={context.user.name} required className={controlClass} /></Field>
        <Field label="닉네임"><input name="nickname" defaultValue={context.user.nickname} required className={controlClass} /></Field>
        <SubmitButton>저장</SubmitButton>
      </ActionForm>
      <section className="rounded-3xl bg-white p-4">
        <h2 className="font-bold">소속 동호회</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {context.memberships.map((item) => (
            <li key={item.id}>
              <Link href={`/clubs/${item.clubId}`} className="flex min-h-11 items-center text-base font-semibold text-pine">
                {item.club.name}
                <span className="ml-2 font-medium text-ink">· {ROLE_LABEL[item.role]}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/clubs/new" className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-2xl border border-line font-semibold">
          새로운 동호회 신청하기
        </Link>
      </section>
      {manager ? (
        <Link href="/leader" className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-pine font-semibold text-white">
          동호회 운영
        </Link>
      ) : null}
      <form action={logoutMember}>
        <button className="min-h-12 w-full rounded-2xl border border-line bg-white font-semibold">로그아웃</button>
      </form>
      <section className="rounded-3xl bg-white p-4">
        <h2 className="font-bold">탈퇴와 개인정보 삭제</h2>
        <p className="mt-2 text-sm leading-6 text-muted">탈퇴하면 로그인과 혜택이 멈춥니다. 방문 기록은 남을 수 있습니다. 개인정보 삭제는 탈퇴 후 이름과 번호를 식별할 수 없게 바꿉니다.</p>
        <form action={submitWithdraw} className="mt-3">
          <button className="min-h-12 w-full rounded-2xl border border-danger/30 text-danger">회원 탈퇴</button>
        </form>
        <ActionForm action={submitAnonymize} className="mt-3">
          <SubmitButton variant="danger">개인정보 삭제 요청</SubmitButton>
        </ActionForm>
      </section>
      <div className="grid gap-2">
        <Link href="/terms" className="flex min-h-11 items-center text-base font-semibold text-pine">이용약관</Link>
        <Link href="/privacy" className="flex min-h-11 items-center text-base font-semibold text-pine">개인정보 처리방침</Link>
      </div>
    </div>
  );
}
