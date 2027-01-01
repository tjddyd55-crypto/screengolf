import {getSettings} from "@/server/settings"
export async function BenefitHighlight() {
  if(!(await getSettings()).benefitEnabled)return null;
  return (
    <section className="ui-card flex items-center gap-3 border border-pine/15" data-testid="benefit-highlight">
      <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-pine">
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
          <path d="M8 11h12v9a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2v-9Z" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 13c-2 0-3-1.2-3-2.4S6.2 8 8.2 8c1.3 0 2.2.8 2.8 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M20 13c2 0 3-1.2 3-2.4S21.8 8 19.8 8c-1.3 0-2.2.8-2.8 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M14 8v14" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </span>
      <p className="text-lg font-bold leading-7">동호회 회원 방문 시 음료 또는 과자 1개 무료</p>
    </section>
  );
}
