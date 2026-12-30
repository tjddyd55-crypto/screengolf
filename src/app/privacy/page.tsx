import { StoreMark } from "@/components/store-mark";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  const settings = await getSettings();
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-8 text-base leading-7">
      <StoreMark />
      <h1 className="text-2xl font-bold">개인정보 처리방침</h1>
      <p>버전 {settings.privacyVersion}</p>
      <p>수집 항목은 이름, 닉네임, 휴대폰 번호, 동호회 가입 정보, 방문 체크인, 혜택 사용 기록, 약관 동의 시각입니다.</p>
      <p>휴대폰 번호는 본인 확인과 계정 식별에 사용합니다. 동호회 회원 목록에는 닉네임, 역할, 가입일만 보여 주며 전화번호는 공개하지 않습니다.</p>
      <p>관리자 화면의 전화번호는 기본적으로 가운데를 가립니다. 전체를 볼 때는 누가 언제 열람했는지 기록합니다.</p>
      <p>회원 탈퇴는 로그인을 막고 동호회 자격을 종료합니다. 방문 기록은 운영 통계를 위해 남을 수 있습니다. 개인정보 삭제를 별도로 요청하면 이름, 닉네임, 휴대폰 번호를 식별할 수 없게 바꿉니다.</p>
    </main>
  );
}
