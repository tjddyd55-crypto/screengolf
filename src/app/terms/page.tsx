import { StoreMark } from "@/components/store-mark";
import { STORE_NAME } from "@/lib/brand";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

export default async function TermsPage() {
  const settings = await getSettings();
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-8 text-base leading-7">
      <StoreMark />
      <h1 className="text-2xl font-bold">이용약관</h1>
      <p>버전 {settings.termsVersion}</p>
      <p>{STORE_NAME} 동호회 회원 서비스는 방문 체크인, 무료 음료·과자 혜택, 동호회 운영, 대회 기록, 통계를 제공합니다.</p>
      <p>게임 이용권 판매와 결제, SG골프 점수 자동 연동은 이 서비스의 범위가 아닙니다. 체크인은 회원이 직접 남기는 방문 기록이며, QR 촬영만으로 현장 방문이 확인되지는 않습니다.</p>
      <p>승인된 동호회의 활성 회원만 무료 혜택을 사용할 수 있습니다. 혜택은 회원 1명당 하루 1개이며, 매장에서 직접 수령합니다.</p>
      <p>허위 체크인, 혜택 반복 수령, 다른 회원 정보 도용은 이용 정지의 사유가 됩니다.</p>
    </main>
  );
}
