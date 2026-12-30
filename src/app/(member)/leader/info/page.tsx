import { updateMyClub } from "@/app/actions/leader";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { requireLeader } from "@/server/leader-guard";

export default async function LeaderInfoPage() {
  const context = await requireLeader(["LEADER"]);
  const club = context.current!.club;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">정보 수정</h1>
      <ActionForm action={updateMyClub}>
        <input type="hidden" name="clubId" value={club.id} />
        <Field label="이름"><input name="name" defaultValue={club.name} className={controlClass} /></Field>
        <Field label="소개"><textarea name="description" defaultValue={club.description} className={`${controlClass} min-h-24 py-3`} /></Field>
        <Field label="문의"><input name="contactInfo" defaultValue={club.contactInfo} className={controlClass} /></Field>
        <Field label="주 이용 요일"><input name="primaryDays" defaultValue={club.primaryDays} className={controlClass} /></Field>
        <Field label="정기모임"><input name="regularMeeting" defaultValue={club.regularMeeting} className={controlClass} /></Field>
        <SubmitButton>정보 저장</SubmitButton>
      </ActionForm>
    </div>
  );
}
