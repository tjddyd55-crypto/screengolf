import Link from "next/link";

export function ClubPathCards() {
  return (
    <div className="grid gap-4">
      <Link href="/clubs/current" className="ui-card block" data-testid="join-existing-club">
        <span className="block text-lg font-bold">기존 동호회 가입하기</span>
        <span className="mt-2 block text-base leading-7 text-muted">이미 등록된 동호회를 선택하여 가입합니다.</span>
      </Link>
      <Link href="/clubs/apply" className="ui-card block" data-testid="apply-new-club">
        <span className="block text-lg font-bold">새로운 동호회 신청하기</span>
        <span className="mt-2 block text-base leading-7 text-muted">우리 모임을 새로운 동호회로 등록합니다.</span>
      </Link>
    </div>
  );
}
