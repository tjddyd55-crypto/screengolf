import { redirect } from "next/navigation";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { StoreMark } from "@/components/store-mark";
import { completeSignup } from "@/app/actions/auth";
import { optionalNext } from "@/lib/utils";
import { readPhoneProof } from "@/server/auth/session";

export default async function JoinProfilePage({ searchParams }: { searchParams: Promise<{ inviteToken?: string; clubId?: string; next?: string }> }) {
  const query = await searchParams;
  const next = optionalNext(query.next);
  const phone = await readPhoneProof();
  if (!phone) redirect(next ? `/join?next=${encodeURIComponent(next)}` : "/join");
  return (
    <main className="ui-page">
      <StoreMark />
      <div>
        <h1 className="ui-title">회원 정보</h1>
        <p className="ui-lead">인증된 번호로 가입합니다. 동호회는 가입을 마친 뒤 고릅니다.</p>
      </div>
      <ActionForm action={completeSignup} className="ui-card flex flex-col gap-4">
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <Field label="이름">
          <input name="name" required autoComplete="name" className={controlClass} />
        </Field>
        <Field label="닉네임">
          <input name="nickname" required className={controlClass} />
        </Field>
        {query.inviteToken ? (
          <>
            <input type="hidden" name="inviteToken" value={query.inviteToken} />
            <input type="hidden" name="inviteClubId" value={query.clubId ?? ""} />
            <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-base leading-7">초대 링크로 가입합니다.</p>
          </>
        ) : null}
        <label className="flex min-h-12 items-center gap-3 text-base leading-7">
          <input type="checkbox" name="agreeTerms" required className="size-5" />
          <span>이용약관에 동의합니다.</span>
        </label>
        <label className="flex min-h-12 items-center gap-3 text-base leading-7">
          <input type="checkbox" name="agreePrivacy" required className="size-5" />
          <span>개인정보 처리방침에 동의합니다.</span>
        </label>
        <div>
          <SubmitButton>가입 완료</SubmitButton>
          <p className="ui-note">가입 후 기존 동호회에 들어가거나 새 동호회를 신청합니다.</p>
        </div>
      </ActionForm>
    </main>
  );
}
