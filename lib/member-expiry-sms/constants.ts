export const MEMBER_EXPIRY_SMS_TIMEZONE = "Asia/Seoul"

export const DEFAULT_RULE_NAME = "만기 3일 전 안내"
export const DEFAULT_OFFSET_KIND = "before" as const
export const DEFAULT_OFFSET_DAYS = 3
export const DEFAULT_SEND_HOUR = 10
export const DEFAULT_SEND_MINUTE = 0

/** 0이면 발송일 당일, 허용 시간 종료까지 같은 날 따라잡기를 허용한다. */
export const DEFAULT_CATCH_UP_GRACE_MINUTES = 0

export const DEFAULT_SEND_WINDOW_START_HOUR = 9
export const DEFAULT_SEND_WINDOW_START_MINUTE = 0
export const DEFAULT_SEND_WINDOW_END_HOUR = 20
export const DEFAULT_SEND_WINDOW_END_MINUTE = 0

export const DEFAULT_STORE_NAME = "일산 가자 24시 스크린 골프"

export const SMS_MAX_BYTES = 90
export const PENDING_STALE_MS = 2 * 60 * 1000
export const MAX_OFFSET_DAYS = 60
export const MAX_CATCH_UP_GRACE_MINUTES = 12 * 60

export const TEMPLATE_VARIABLES = [
  "이름",
  "닉네임",
  "요금제",
  "만기일",
  "남은일수",
  "연장금액",
  "은행명",
  "계좌번호",
  "예금주",
  "매장명",
  "매장전화번호",
] as const

export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number]

export const DEFAULT_MESSAGE_TEMPLATE = `[일산 가자 24시 스크린 골프]

{이름}님 안녕하세요.

이용 중이신 {요금제} 이용기간이
{남은일수}일 후 만료됩니다.

■ 만기일 : {만기일}
■ 연장금액 : {연장금액}원

연장을 원하시면 아래 계좌로 입금 부탁드립니다.

■ {은행명}
■ {계좌번호}
■ 예금주 : {예금주}

입금 시 회원님 성함으로 부탁드립니다.

이미 입금하신 경우 본 문자는 양해 부탁드립니다.

감사합니다.`

export const OFFSET_KINDS = ["before", "on", "after"] as const
export type OffsetKind = (typeof OFFSET_KINDS)[number]

export const SEND_STATUSES = [
  "pending",
  "sent",
  "failed",
  "unknown",
  "excluded",
] as const
export type SendStatus = (typeof SEND_STATUSES)[number]

export const EXCLUSION_REASONS = [
  "inactive",
  "deleted",
  "no_phone",
  "invalid_phone",
  "no_expiry",
  "plan_mismatch",
  "opt_out",
  "already_sent",
  "expiry_changed",
  "feature_off",
  "rule_disabled",
  "after_expiry_disabled",
  "outside_window",
  "missing_template_value",
  "carry_over_blocked",
] as const
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number]

export const EXCLUSION_REASON_LABELS: Record<ExclusionReason, string> = {
  inactive: "비활성 회원",
  deleted: "삭제된 회원",
  no_phone: "연락처 없음",
  invalid_phone: "잘못된 번호",
  no_expiry: "만기일 미등록",
  plan_mismatch: "대상 요금제 아님",
  opt_out: "개별 수신 제외",
  already_sent: "동일 규칙 이미 발송",
  expiry_changed: "만기일 변경됨",
  feature_off: "자동 발송 OFF",
  rule_disabled: "규칙 비활성",
  after_expiry_disabled: "만기 후 규칙 비활성",
  outside_window: "발송 시각 아님",
  missing_template_value: "필수 치환 값 누락",
  carry_over_blocked: "제외/이월 불가",
}
