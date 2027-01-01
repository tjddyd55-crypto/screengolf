import { issueQrAction, revokeQrAction } from "@/app/actions/admin";
import { rotateQrAction, saveQrSettingsAction } from "@/app/actions/rewards";
import { ActionForm, Field, SubmitButton, controlClass } from "@/components/action-form";
import { prisma } from "@/lib/prisma";
import { qrDownloadIssue, qrUrlById } from "@/server/checkin";
import { requireAdmin } from "@/server/auth/require-admin";
import { getSettings } from "@/server/settings";

export default async function QrAdminPage({ searchParams }: { searchParams: Promise<{ confirm?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const settings = await getSettings();
  const codes = await prisma.qrCode.findMany({ orderBy: { createdAt: "desc" } });
  const realtimeOnly = settings.qrMode === "REALTIME";
  const urls = realtimeOnly
    ? codes.map((code) => ({ id: code.id, url: null as string | null, issue: null as string | null, active: code.isActive, label: code.label }))
    : await Promise.all(codes.map(async (code) => ({ id: code.id, url: await qrUrlById(code.id), issue: await qrDownloadIssue(code.id), active: code.isActive, label: code.label })));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">QR 코드</h1>
      <p className="text-base leading-7 text-muted">손님이 스캔하면 체크인 화면이 열립니다. 실시간 QR은 기본 60초마다 바뀌며, 실시간 모드에서는 예전 고정 QR로 체크인할 수 없습니다.</p>
      {realtimeOnly ? <p className="rounded-3xl bg-white p-4 text-base leading-7">실시간 QR 주소는 승인된 전광판 서버만 받습니다. 이 화면에는 현재 실시간 토큰을 표시하지 않습니다.</p> : null}
      <ActionForm action={saveQrSettingsAction} className="ui-card space-y-3">
        <Field label="QR 방식">
          <select name="qrMode" defaultValue={settings.qrMode} className={controlClass}>
            <option value="LEGACY">기존 고정 QR 허용</option>
            <option value="REALTIME">실시간 QR만 사용</option>
          </select>
        </Field>
        <Field label="실시간 QR 유효시간(초)"><input name="qrTtlSeconds" type="number" min={30} max={300} defaultValue={settings.qrTtlSeconds} className={controlClass} /></Field>
        <label className="flex min-h-12 items-center gap-2 text-base"><input type="checkbox" name="storeNetworkCheckEnabled" defaultChecked={settings.storeNetworkCheckEnabled} /> 향후 매장 네트워크 확인 사용(현재는 강제하지 않음)</label>
        <Field label="전광판 관리자 주소(링크만)"><input name="displayAdminUrl" defaultValue={settings.displayAdminUrl} className={controlClass} /></Field>
        <SubmitButton>QR 설정 저장</SubmitButton>
      </ActionForm>
      <ActionForm action={rotateQrAction}><SubmitButton>실시간 QR 강제 재발급</SubmitButton></ActionForm>
      {realtimeOnly ? null : (
        <ActionForm action={issueQrAction}>
          <Field label="이름"><input name="label" defaultValue="매장 고정 QR" className={controlClass} /></Field>
          <SubmitButton>QR 발급</SubmitButton>
        </ActionForm>
      )}
      <ul className="space-y-3">
        {urls.map((code) => (
          <li key={code.id} className="rounded-3xl bg-white p-4 text-base">
            <p className="font-semibold">{code.label} · {code.active ? "사용 중" : "폐기"}</p>
            {code.url ? (
              <>
                <p className="mt-1 text-sm text-muted">스캔하면 열리는 주소</p>
                <p className="mt-1 break-all">{code.url}</p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <a className="flex min-h-12 items-center justify-center rounded-2xl bg-pine text-base font-semibold text-white" href={`/api/qr/${code.id}/png`}>그림 저장</a>
                  <a className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold" href={`/api/qr/${code.id}/pdf`}>인쇄용 파일</a>
                </div>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted">{realtimeOnly ? "실시간 모드에서는 고정 QR 주소를 표시하지 않습니다." : (code.issue ?? "고정 QR 다운로드 주소를 만들지 못했습니다.")}</p>
            )}
            {code.active && query.confirm === code.id ? (
              <form action={revokeQrAction} className="mt-3 space-y-2">
                <p className="leading-7">이 QR을 폐기하면 매장에서 더 이상 쓸 수 없습니다.</p>
                <input type="hidden" name="id" value={code.id} />
                <input type="hidden" name="confirm" value="yes" />
                <button className="min-h-12 w-full rounded-2xl bg-danger text-base font-semibold text-white">폐기 확인</button>
                <a href="/admin/qr" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-base font-semibold">취소</a>
              </form>
            ) : null}
            {code.active && query.confirm !== code.id ? (
              <a href={`/admin/qr?confirm=${code.id}`} className="mt-3 flex min-h-12 items-center justify-center rounded-2xl border border-danger text-base text-danger">
                폐기
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
