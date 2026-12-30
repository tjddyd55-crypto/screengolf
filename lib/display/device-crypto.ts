import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

export const PAIRING_CODE_TTL_MS = 10 * 60 * 1000
export const PAIRING_CODE_LENGTH = 8
export const PAIRING_MAX_ATTEMPTS = 5
export const PAIRING_RATE_WINDOW_MS = 10 * 60 * 1000
export const PAIRING_RATE_MAX = 8
export const PENDING_MAX_PER_UNIT = 5
export const PENDING_MAX_PER_CLIENT = 2
export const DEVICE_CREDENTIAL_TTL_SEC = 400 * 24 * 60 * 60
export const DEVICE_COOKIE_NAME = "display_device"

const PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

export function secretsMatch(plain: string, hash: string | null): boolean {
  if (!hash) return false
  const left = Buffer.from(hashSecret(plain), "hex")
  const right = Buffer.from(hash, "hex")
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export function createDeviceId(): string {
  return randomBytes(16).toString("hex")
}

export function createDeviceCredential(): string {
  return randomBytes(32).toString("hex")
}

export function createPairingCode(): string {
  const bytes = randomBytes(PAIRING_CODE_LENGTH)
  let code = ""
  for (let i = 0; i < PAIRING_CODE_LENGTH; i += 1) {
    code += PAIRING_ALPHABET[bytes[i]! % PAIRING_ALPHABET.length]
  }
  return code
}

export function normalizePairingCode(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")
}

export function shortenClientHint(userAgent: string | null | undefined): string {
  const ua = userAgent?.trim() ?? ""
  if (!ua) return "알 수 없는 브라우저"

  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Chrome/")
      ? "Chrome"
      : ua.includes("Firefox/")
        ? "Firefox"
        : ua.includes("Safari/")
          ? "Safari"
          : "브라우저"

  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Android")
      ? "Android"
      : ua.includes("iPhone") || ua.includes("iPad")
        ? "iOS"
        : ua.includes("Mac OS")
          ? "macOS"
          : ua.includes("Linux")
            ? "Linux"
            : "기기"

  return `${browser} · ${os}`
}
