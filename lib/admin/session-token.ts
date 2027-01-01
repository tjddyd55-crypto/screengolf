import {
  ADMIN_PASSWORD_ENV,
  ADMIN_SESSION_SECRET_ENV,
} from "@/lib/admin/constants-auth"

const SESSION_MAX_AGE_SEC = 24 * 60 * 60
const encoder = new TextEncoder()

function readEnv(name: string): string {
  return (process.env[name] ?? "").trim()
}

export function getAdminPassword(): string {
  return readEnv(ADMIN_PASSWORD_ENV)
}

export function getAdminSessionSecret(): string {
  return readEnv(ADMIN_SESSION_SECRET_ENV)
}

export function isAdminAuthConfigured(): boolean {
  return getAdminPassword().length > 0 && getAdminSessionSecret().length > 0
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value))
  return new Uint8Array(digest)
}

function timingSafeEqualBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false

  let mismatch = 0
  for (let i = 0; i < left.length; i++) {
    mismatch |= left[i] ^ right[i]
  }
  return mismatch === 0
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message),
  )

  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

function timingSafeEqualHex(left: string, right: string): boolean {
  if (left.length !== right.length) return false

  let mismatch = 0
  for (let i = 0; i < left.length; i++) {
    mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i)
  }
  return mismatch === 0
}

export async function createSessionToken(): Promise<string> {
  if (!isAdminAuthConfigured()) {
    throw new Error("관리자 인증 환경변수가 설정되지 않았습니다.")
  }

  const expires = Date.now() + SESSION_MAX_AGE_SEC * 1000
  const hmac = await hmacSha256Hex(getAdminSessionSecret(), String(expires))
  return `${expires}.${hmac}`
}

export async function verifySessionToken(token: string): Promise<boolean> {
  try {
    if (!isAdminAuthConfigured()) return false

    const [expires, hmac] = token.split(".")
    if (!expires || !hmac) return false
    if (!/^\d+$/.test(expires)) return false
    if (Date.now() > Number(expires)) return false

    const expected = await hmacSha256Hex(getAdminSessionSecret(), expires)
    return timingSafeEqualHex(hmac, expected)
  } catch {
    return false
  }
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (!isAdminAuthConfigured()) return false

  const [actualHash, expectedHash] = await Promise.all([
    sha256Bytes(password),
    sha256Bytes(getAdminPassword()),
  ])
  return timingSafeEqualBytes(actualHash, expectedHash)
}

export function getSessionMaxAgeSec(): number {
  return SESSION_MAX_AGE_SEC
}
