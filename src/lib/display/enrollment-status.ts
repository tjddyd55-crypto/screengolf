export type EnrollmentStatus = "pending" | "approved" | "revoked"

export const ENROLLMENT_STATUS_LABEL: Record<EnrollmentStatus, string> = {
  pending: "대기",
  approved: "승인됨",
  revoked: "폐기됨",
}

export function enrollmentStatusLabel(status: EnrollmentStatus): string {
  return ENROLLMENT_STATUS_LABEL[status]
}

export function formatPairingCountdown(
  expiresAt: string | null,
  nowMs = Date.now(),
): string {
  if (!expiresAt) return "만료됨"
  const remainingMs = Date.parse(expiresAt) - nowMs
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return "만료됨"
  const totalSec = Math.ceil(remainingMs / 1000)
  const minutes = Math.floor(totalSec / 60)
  const seconds = totalSec % 60
  return `남은 시간 ${minutes}분 ${String(seconds).padStart(2, "0")}초`
}
