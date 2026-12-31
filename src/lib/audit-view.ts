import { maskPhone } from "@/lib/phone";

export const AUDIT_PAGE_SIZE = 20;

const SECRET_KEY = /password|secret|token|api[_-]?key|authorization|codehash|seal|cookie/i;
const PHONE_IN_TEXT = /01[0-9][\s.-]*\d{3,4}[\s.-]*\d{4}/g;
const URL_IN_TEXT = /postgres(?:ql)?:\/\/\S+/gi;

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  PERSONAL_CANCEL: "개인 리워드 지급 취소",
  PERSONAL_PAY: "개인 리워드 지급",
  CLUB_STATUS: "동호회 상태 변경",
  CLUB_ADMIN_CREATE: "관리자 동호회 등록",
  CLUB_ADMIN_UPDATE: "관리자 동호회 정보 수정",
  CLUB_ADMIN_DEACTIVATE: "동호회 비활성화",
  CLUB_ADMIN_MEMBER_ADD: "관리자 회원 추가",
  CLUB_ADMIN_MEMBER_ROLE: "관리자 회원 역할 변경",
  CLUB_ADMIN_INVITE: "관리자 가입 초대 발급",
  CLUB_ADMIN_INVITE_REVOKE: "관리자 가입 초대 폐기",
  CLUB_APPLICATION: "동호회 신청 처리",
  USER_STATUS: "회원 상태 변경",
  REVEAL_PHONE: "전화번호 열람",
  SETTINGS_UPDATE: "서비스 설정 변경",
  NOTICE_CREATE: "공지 작성",
  NOTICE_UPDATE: "공지 수정",
  NOTICE_DELETE: "공지 삭제",
  TOURNAMENT_CREATE: "대회 등록",
  TOURNAMENT_SCORE: "대회 점수 입력",
  QR_ISSUE: "QR 발급",
  QR_REVOKE: "QR 폐기",
  INVENTORY_CREATE: "재고 품목 등록",
  INVENTORY_STOCK: "재고 수량 변경",
  INVENTORY_AUDIT: "재고 실사",
  ADMIN_BOOTSTRAP: "관리자 최초 생성",
  ADMIN_PASSWORD_RECOVERY: "관리자 비밀번호 복구",
  ADMIN_ENVIRONMENT_SYNC: "관리자 환경변수 반영",
  ADMIN_PASSWORD_CHANGE: "관리자 비밀번호 변경",
  MEMBER_VIEW: "회원 정보 열람",
  CHECKIN_CANCEL: "체크인 취소",
  QR_SETTINGS: "QR 설정 변경",
  QR_ROTATE: "실시간 QR 재발급",
  REWARD_EVENT_SAVE: "상품 정책 저장",
  REWARD_PAY: "상품 지급",
  REWARD_CANCEL: "상품 지급 취소",
  REWARD_MONTH_CLOSE: "상품 월 마감",
  DISPLAY_REFRESH: "전광판 새로고침",
  DISPLAY_DEVICE_RENAME: "전광판 장비 이름 변경",
  CLUB_DISPLAY: "동호회 전광판 공개",
  PERFORMANCE_CSV: "동호회 실적 CSV",
};

export const AUDIT_ENTITY_LABEL: Record<string, string> = {
  MemberGrant: "개인 리워드",
  MemberRewardRule: "개인 리워드 정책",
  Announcement: "공지",
  User: "회원",
  Club: "동호회",
  Tournament: "대회",
  QrCode: "QR 코드",
  InventoryItem: "재고 품목",
  AppSetting: "서비스 설정",
  AdminUser: "관리자",
  RewardEvent: "상품 정책",
  RewardPayout: "상품 지급",
  RewardAchievement: "상품 달성",
  CheckIn: "체크인",
  DisplayCommand: "전광판 명령",
  DisplayDevice: "전광판 장비",
};

const KEY_LABEL: Record<string, string> = {
  reason: "사유",
  status: "상태",
  role: "역할",
  delta: "수량 변화",
  type: "구분",
  expectedQty: "예상 수량",
  actualQty: "실사 수량",
  difference: "차이",
  note: "메모",
  memo: "메모",
  password: "비밀번호",
  secret: "비밀값",
  token: "비밀값",
};

const SHARED_VALUE: Record<string, string> = {
  LEADER: "동호회장",
  STAFF: "운영진",
  MEMBER: "회원",
  PENDING: "승인 대기",
  REJECTED: "반려",
  WITHDRAWN: "탈퇴",
  INBOUND: "입고",
  ADJUSTMENT: "조정",
  AUDIT: "실사",
  INITIAL: "초기",
  BENEFIT_CLAIM: "혜택 사용",
  HOLD: "보류",
  OUTBOUND: "출고",
  DRINK: "음료",
  SNACK: "과자",
  PUBLISHED: "게시",
  DRAFT: "임시",
  ARCHIVED: "보관",
  GLOBAL: "전체",
  CLUB: "동호회",
  SCHEDULED: "예정",
  COMPLETED: "종료",
  APPROVED: "승인",
  PAID: "지급 완료",
  PENDING_PAYOUT: "지급 대기",
  ACHIEVED: "목표 달성",
  CANCELLED: "지급 취소",
  CANCELED: "지급 취소",
  EXPIRED: "유효기간 만료",
  IN_PROGRESS: "진행 중",
  LEGACY: "기존 고정 QR",
  REALTIME: "실시간 QR",
};

export function sanitizeAuditText(value: string): string {
  return value.replace(URL_IN_TEXT, "postgresql://***").replace(PHONE_IN_TEXT, (phone) => maskPhone(phone));
}

export function sanitizeAuditMetadata(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sanitizeAuditMetadata(item));
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      output[key] = SECRET_KEY.test(key) ? "숨김" : sanitizeAuditMetadata(item);
    }
    return output;
  }
  if (typeof value === "string") return sanitizeAuditText(value);
  return value;
}

function statusWord(value: string, action?: string): string | null {
  if (action === "CLUB_APPLICATION") {
    if (value === "PENDING") return "접수 대기";
    if (value === "ACTIVE") return "승인";
    if (value === "HOLD") return "보류";
    if (value === "REJECTED") return "거절";
    if (value === "SUSPENDED") return "운영 정지";
  }
  if (value === "ACTIVE") return action === "CLUB_STATUS" ? "운영 중" : "활성";
  if (value === "SUSPENDED") return action === "CLUB_STATUS" ? "운영 정지" : "정지";
  return SHARED_VALUE[value] ?? null;
}

function scalarWord(value: unknown, action?: string): string | null {
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value !== "string" || value.trim() === "") return null;
  const mapped = statusWord(value, action);
  if (mapped) return mapped;
  if (/^[A-Z0-9_]+$/.test(value)) return null;
  return sanitizeAuditText(value);
}

function metadataClubName(metadata: unknown): string {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return "";
  const value = (metadata as Record<string, unknown>).clubName;
  return typeof value === "string" ? sanitizeAuditText(value).trim() : "";
}

export function auditSubject(entityType: string, metadata: unknown, clubName?: string | null): string {
  const entity = AUDIT_ENTITY_LABEL[entityType] ?? "항목";
  if (entityType !== "Club") return entity;
  const name = metadataClubName(metadata) || sanitizeAuditText(clubName ?? "").trim();
  return name ? `${entity} ${name}` : entity;
}

export function formatAuditChange(value: unknown, action?: string): string {
  const clean = sanitizeAuditMetadata(value);
  if (!clean || typeof clean !== "object" || Array.isArray(clean)) return "";
  const parts: string[] = [];
  for (const [key, item] of Object.entries(clean as Record<string, unknown>)) {
    if (SECRET_KEY.test(key)) {
      parts.push("비밀값: 숨김");
      continue;
    }
    const label = KEY_LABEL[key];
    if (!label) continue;
    let text: string | null = null;
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const record = item as Record<string, unknown>;
      const from = scalarWord(record.from ?? record.before, action);
      const to = scalarWord(record.to ?? record.after, action);
      if (from && to) text = `${from} → ${to}`;
      else text = to ?? from;
    } else if (key === "reason" && typeof item === "string") {
      text = sanitizeAuditText(item);
    } else {
      text = scalarWord(item, action);
    }
    if (text) parts.push(`${label}: ${text}`);
  }
  return parts.join(" · ");
}
