import { requireAdmin } from "@/server/auth/require-admin";
import { formatKstDateTime } from "@/lib/kst";
import { getSettings } from "@/server/settings";
import { listDisplayDeviceStatus } from "@/server/display-api";
import { displayDeviceTitle, displayModeLabel, displayScreenLabel } from "@/lib/display-device-view";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { refreshDisplayAction, renameDisplayDeviceAction, rotateQrAction } from "@/app/actions/rewards";

export default async function DisplaysAdminPage() {
  await requireAdmin();
  const [devices, settings] = await Promise.all([listDisplayDeviceStatus(), getSettings()]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">전광판 장비</h1>
      <p className="text-base leading-7 text-muted">여기 표시는 화면 프로그램의 마지막 서버 통신입니다. 실제 모니터 전원 상태는 확인할 수 없어 정상으로 표시하지 않습니다.</p>
      {settings.displayAdminUrl ? <a href={settings.displayAdminUrl} className="inline-flex min-h-12 items-center rounded-2xl border border-line px-4 text-base font-semibold">전광판 관리자로 이동</a> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <ActionForm action={refreshDisplayAction}><SubmitButton>원격 화면 새로고침</SubmitButton></ActionForm>
        <ActionForm action={rotateQrAction}><SubmitButton>QR 강제 갱신</SubmitButton></ActionForm>
      </div>
      {devices.length === 0 ? <p className="text-base">아직 전광판 통신 기록이 없습니다.</p> : null}
      <ul className="space-y-3">
        {devices.map((device) => (
          <li key={device.deviceId} className="rounded-3xl bg-white p-4 text-base leading-7">
            <p className="font-bold">{displayDeviceTitle(device)} · {device.online ? "온라인" : "오프라인"}</p>
            <p className="text-sm text-muted">장비 번호 {device.deviceId}</p>
            <p>화면 {displayScreenLabel(device.screen, device.unit)} · 모드 {displayModeLabel(device.mode)}</p>
            <p>마지막 서버 통신 {formatKstDateTime(device.lastContactAt)}</p>
            <p>마지막 데이터 갱신 {device.lastDataAt ? formatKstDateTime(device.lastDataAt) : "기록 없음"}</p>
            <p>모니터 전원 상태: 확인할 수 없음</p>
            <ActionForm action={renameDisplayDeviceAction} className="mt-3 space-y-2">
              <input type="hidden" name="deviceId" value={device.deviceId} />
              <Field label="장비 이름">
                <input name="adminLabel" required defaultValue={device.adminLabel || device.label} className={controlClass} />
              </Field>
              <SubmitButton>이름 저장</SubmitButton>
            </ActionForm>
          </li>
        ))}
      </ul>
    </div>
  );
}
