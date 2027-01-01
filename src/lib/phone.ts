export function normalizeKrMobile(raw: string): string {
  return String(raw ?? "").trim().replace(/\D/g, "");
}

export function validateKrMobileDigits(digits: string): string | null {
  if (!digits) return "휴대폰 번호를 입력해 주세요.";
  if (!/^01[0-9]\d{7,8}$/.test(digits)) return "올바른 휴대폰 번호 형식이 아닙니다.";
  return null;
}

export function formatPhone(phone: string): string {
  const digits = normalizeKrMobile(phone);
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return digits;
}

export function maskPhone(phone: string): string {
  const digits = normalizeKrMobile(phone);
  if (digits.length < 7) return "***";
  return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
}
