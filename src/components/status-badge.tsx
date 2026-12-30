import { CLUB_STATUS_LABEL, ROLE_LABEL, USER_STATUS_LABEL } from "@/lib/labels";

type Tone = "good" | "warn" | "bad" | "neutral";

const TONE: Record<Tone, string> = {
  good: "bg-emerald-50 text-pine",
  warn: "bg-amber-50 text-brass",
  bad: "bg-red-50 text-danger",
  neutral: "bg-sand text-ink",
};

const CLUB_TONE: Record<string, Tone> = { ACTIVE: "good", PENDING: "warn", HOLD: "warn", SUSPENDED: "bad", REJECTED: "bad" };
const USER_TONE: Record<string, Tone> = { ACTIVE: "good", SUSPENDED: "bad", WITHDRAWN: "neutral" };
const REQUEST_LABEL: Record<string, string> = { PENDING: "승인 대기", APPROVED: "승인", REJECTED: "거절" };
const REQUEST_TONE: Record<string, Tone> = { PENDING: "warn", APPROVED: "good", REJECTED: "bad" };

export function StatusBadge({
  kind,
  value,
}: {
  kind: "club" | "user" | "member" | "request" | "role";
  value: string;
}) {
  const label =
    kind === "club"
      ? (CLUB_STATUS_LABEL[value as keyof typeof CLUB_STATUS_LABEL] ?? "알 수 없음")
      : kind === "role"
        ? (ROLE_LABEL[value as keyof typeof ROLE_LABEL] ?? "알 수 없음")
        : kind === "request"
          ? (REQUEST_LABEL[value] ?? "알 수 없음")
          : (USER_STATUS_LABEL[value as keyof typeof USER_STATUS_LABEL] ?? "알 수 없음");
  const tone =
    kind === "club" ? (CLUB_TONE[value] ?? "neutral") : kind === "role" ? "neutral" : kind === "request" ? (REQUEST_TONE[value] ?? "neutral") : (USER_TONE[value] ?? "neutral");
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-sm font-semibold ${TONE[tone]}`}>{label}</span>;
}
