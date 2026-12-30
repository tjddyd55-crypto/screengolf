const PII_KEY_PATTERN =
  /(phone|mobile|memberid|member_id|userid|user_id|email|realname|real_name|fullname|full_name|resident|ssn|password|secret|token|apikey|api_key|session)/i

const ALLOWED_TOKEN_KEYS = new Set(["token"])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function looksLikePhone(value: string): boolean {
  const digits = value.replace(/\D/g, "")
  return digits.length >= 10 && digits.length <= 11 && /^01/.test(digits)
}

/**
 * 전광판 공개 응답에서 개인정보로 보이는 필드를 제거한다.
 * QR token/checkinUrl은 체크인에 필요하므로 유지한다.
 */
export function stripPersonalData<T>(value: T, parentKey = ""): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripPersonalData(item, parentKey)) as T
  }

  if (!isPlainObject(value)) {
    if (typeof value === "string" && looksLikePhone(value)) {
      return "" as T
    }
    return value
  }

  const next: Record<string, unknown> = {}
  for (const [key, nested] of Object.entries(value)) {
    if (PII_KEY_PATTERN.test(key) && !ALLOWED_TOKEN_KEYS.has(key)) {
      continue
    }
    if (key === "memberName" || key === "member_name" || key === "nickname") {
      continue
    }
    next[key] = stripPersonalData(nested, key)
  }
  return next as T
}

export function containsPersonalData(value: unknown): boolean {
  const serialized = JSON.stringify(value)
  if (!serialized) return false
  if (/"phone"\s*:/.test(serialized)) return true
  if (/"memberId"\s*:/.test(serialized)) return true
  if (/"member_id"\s*:/.test(serialized)) return true
  if (/01[016789]-?\d{3,4}-?\d{4}/.test(serialized)) return true
  return false
}

export function containsClubApiSecret(
  value: unknown,
  apiKey: string | null,
): boolean {
  if (!apiKey) return false
  const serialized = JSON.stringify(value) ?? ""
  return serialized.includes(apiKey)
}
