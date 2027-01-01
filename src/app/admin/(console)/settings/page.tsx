import { saveSettingsAction } from "@/app/actions/admin";
import { changeAdminPasswordAction } from "@/app/actions/rewards";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { won } from "@/lib/utils";
import { resolveAligoCredentials, isAligoTestModeOn } from "@/server/sms/aligo";
import { isTestSmsMode } from "@/lib/env";
import { getSettings } from "@/server/settings";
import { requireAdmin } from "@/server/auth/require-admin";

export default async function SettingsPage() {
  await requireAdmin();
  const settings = await getSettings();
  const aligo = resolveAligoCredentials();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">서비스 설정</h1>
      <section className="rounded-3xl bg-white p-4 text-base leading-7">
        <p>문자 발송 {aligo.ready ? "준비됨" : "아직 연결되지 않음"}</p>
        <p>시험 발송 {isAligoTestModeOn() ? "켜짐" : "꺼짐"} · 화면 인증번호 {isTestSmsMode() ? "켜짐" : "꺼짐"}</p>
        <p>현재 10회 이용권 {won(settings.pass10Price)} · 심야 {settings.nightFlatHours} {won(settings.nightFlatPrice)}</p>
        <p>하루 혜택은 데이터 제약 때문에 최대 1개입니다. 프로그램을 끄면 0으로 저장됩니다.</p>
      </section>
      <ActionForm action={saveSettingsAction}>
        <Field label="매장명"><input name="storeName" defaultValue={settings.storeName} className={controlClass} /></Field>
        <Field label="로고 문구"><input name="logoText" defaultValue={settings.logoText} className={controlClass} /></Field>
        <Field label="혜택 문구"><textarea name="benefitCopy" defaultValue={settings.benefitCopy} className={`${controlClass} min-h-24 py-3`} /></Field>
        <label className="flex gap-2 text-sm"><input type="checkbox" name="benefitEnabled" defaultChecked={settings.benefitEnabled} /> 혜택 프로그램 사용</label>
        <Field label="최소 동호회 인원"><input name="minClubMembers" type="number" min={1} defaultValue={settings.minClubMembers} className={controlClass} /></Field>
        <Field label="운영 상태">
          <select name="operatingMode" defaultValue={settings.operatingMode} className={controlClass}><option value="staging">테스트 운영</option><option value="live">정식 운영 표시</option></select>
        </Field>
        <label className="flex gap-2 text-sm"><input type="checkbox" name="signupsEnabled" defaultChecked={settings.signupsEnabled} /> 신규 가입 받기</label>
        <Field label="10회 이용권 가격"><input name="pass10Price" type="number" defaultValue={settings.pass10Price} className={controlClass} /></Field>
        <Field label="심야 정액"><input name="nightFlatPrice" type="number" defaultValue={settings.nightFlatPrice} className={controlClass} /></Field>
        <Field label="심야 시간"><input name="nightFlatHours" defaultValue={settings.nightFlatHours} className={controlClass} /></Field>
        <SubmitButton>저장</SubmitButton>
      </ActionForm>
      <ActionForm action={changeAdminPasswordAction} className="ui-card space-y-3">
        <h2 className="text-lg font-bold">관리자 비밀번호 변경</h2>
        <Field label="현재 비밀번호"><input name="currentPassword" type="password" required className={controlClass} /></Field>
        <Field label="새 비밀번호"><input name="nextPassword" type="password" required className={controlClass} /></Field>
        <Field label="새 비밀번호 확인"><input name="confirmation" type="password" required className={controlClass} /></Field>
        <SubmitButton>비밀번호 변경</SubmitButton>
      </ActionForm>
    </div>
  );
}
