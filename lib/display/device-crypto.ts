import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

export const PAIRING_CODE_TTL_MS = 5 * 60 * 1000
export const PAIRING_CODE_LENGTH = 8
export const PAIRING_MAX_ATTEMPTS = 5
export const PAIRING_RATE_WINDOW_MS = 10 * 60 * 1000
export const PAIRING_RATE_MAX = 8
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
