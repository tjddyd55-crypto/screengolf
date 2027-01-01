export const ROLE_LABEL = { LEADER: "동호회장", STAFF: "운영진", MEMBER: "회원" } as const;
export const CLUB_STATUS_LABEL = {
  PENDING: "접수 대기",
  ACTIVE: "운영 중",
  SUSPENDED: "운영 정지",
  REJECTED: "거절",
  HOLD: "보류",
} as const;
export const APPLICATION_STATUS_LABEL = {
  PENDING: "접수 대기",
  ACTIVE: "승인",
  HOLD: "보류",
  REJECTED: "거절",
  SUSPENDED: "운영 정지",
} as const;
export const MOVEMENT_LABEL = {
  INITIAL: "초기",
  INBOUND: "입고",
  ADJUSTMENT: "조정",
  AUDIT: "실사",
  BENEFIT_CLAIM: "혜택 사용",
} as const;

export function movementLabel(type: string): string {
  if (type === "OUTBOUND") return "출고";
  if (Object.prototype.hasOwnProperty.call(MOVEMENT_LABEL, type)) return MOVEMENT_LABEL[type as keyof typeof MOVEMENT_LABEL];
  return "기타";
}
export const USER_STATUS_LABEL = { ACTIVE: "활성", SUSPENDED: "정지", WITHDRAWN: "탈퇴" } as const;
export const CATEGORY_LABEL = { DRINK: "음료", SNACK: "과자" } as const;
export const SOURCE_LABEL = { APPLICATION: "가입 신청", INVITE: "초대 링크", ADMIN: "관리자 등록" } as const;
export const NOTICE_STATUS_LABEL = { DRAFT: "임시", PUBLISHED: "게시", ARCHIVED: "보관" } as const;
export const TOURNAMENT_STATUS_LABEL = { SCHEDULED: "예정", COMPLETED: "종료" } as const;
export const REWARD_PAYOUT_ACTION_LABEL = { PAID: "지급 완료", CANCELLED: "지급 취소", CANCELED: "지급 취소" } as const;

export function rewardPayoutActionLabel(action: string): string {
  if (Object.prototype.hasOwnProperty.call(REWARD_PAYOUT_ACTION_LABEL, action)) {
    return REWARD_PAYOUT_ACTION_LABEL[action as keyof typeof REWARD_PAYOUT_ACTION_LABEL];
  }
  return "기타 기록";
}

export type ActionState = { error?: string; ok?: string } | null;
