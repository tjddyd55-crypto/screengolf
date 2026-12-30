import { getDb } from "./sqlite"
import {
  createDeviceCredential,
  createDeviceId,
  createPairingCode,
  DEVICE_CREDENTIAL_TTL_SEC,
  hashSecret,
  normalizePairingCode,
  PAIRING_CODE_TTL_MS,
  PAIRING_MAX_ATTEMPTS,
  PAIRING_RATE_MAX,
  PAIRING_RATE_WINDOW_MS,
  secretsMatch,
} from "@/lib/display/device-crypto"

export type EnrolledDeviceStatus = "pending" | "approved" | "revoked"

export type EnrolledDevice = {
  id: string
  label: string
  unit_code: string
  status: EnrolledDeviceStatus
  pairing_expires_at: string | null
  pairing_attempts: number
  credential_claimed: boolean
  last_seen_at: string | null
  created_at: string
  updated_at: string
}

type DeviceRow = {
  id: string
  label: string
  unit_code: string
  status: EnrolledDeviceStatus
  pairing_code_hash: string | null
  pairing_expires_at: string | null
  pairing_attempts: number
  credential_hash: string | null
  credential_expires_at: string | null
  credential_claimed: number
  last_seen_at: string | null
  created_at: string
  updated_at: string
}

function mapDevice(row: DeviceRow): EnrolledDevice {
  return {
    id: row.id,
    label: row.label,
    unit_code: row.unit_code,
    status: row.status,
    pairing_expires_at: row.pairing_expires_at,
    pairing_attempts: row.pairing_attempts,
    credential_claimed: row.credential_claimed === 1,
    last_seen_at: row.last_seen_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function writeAudit(
  deviceId: string | null,
  action: string,
  actor: string,
  detail?: string,
): void {
  getDb()
    .prepare(
      `INSERT INTO display_device_audit (device_id, action, actor, detail)
       VALUES (?, ?, ?, ?)`,
    )
    .run(deviceId, action, actor, detail ?? null)
}

export function listEnrollmentAudit(limit = 50) {
  return getDb()
    .prepare(
      `SELECT id, device_id, action, actor, detail, created_at
       FROM display_device_audit
       ORDER BY id DESC LIMIT ?`,
    )
    .all(limit)
}

function getDeviceRow(id: string): DeviceRow | null {
  const row = getDb()
    .prepare(`SELECT * FROM display_enrolled_devices WHERE id = ?`)
    .get(id) as DeviceRow | undefined
  return row ?? null
}

export function listEnrolledDevices(): EnrolledDevice[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM display_enrolled_devices
       ORDER BY created_at DESC`,
    )
    .all() as DeviceRow[]
  return rows.map(mapDevice)
}

export function consumePairingRate(rateKey: string, nowMs = Date.now()): boolean {
  const row = getDb()
    .prepare(
      `SELECT window_started_at, attempt_count FROM display_pairing_rate
       WHERE rate_key = ?`,
    )
    .get(rateKey) as
    | { window_started_at: string; attempt_count: number }
    | undefined

  if (!row) {
    getDb()
      .prepare(
        `INSERT INTO display_pairing_rate (rate_key, window_started_at, attempt_count)
         VALUES (?, ?, 1)`,
      )
      .run(rateKey, new Date(nowMs).toISOString())
    return true
  }

  const started = Date.parse(row.window_started_at)
  if (!Number.isFinite(started) || nowMs - started > PAIRING_RATE_WINDOW_MS) {
    getDb()
      .prepare(
        `UPDATE display_pairing_rate
         SET window_started_at = ?, attempt_count = 1
         WHERE rate_key = ?`,
      )
      .run(new Date(nowMs).toISOString(), rateKey)
    return true
  }

  if (row.attempt_count >= PAIRING_RATE_MAX) return false

  getDb()
    .prepare(
      `UPDATE display_pairing_rate
       SET attempt_count = attempt_count + 1
       WHERE rate_key = ?`,
    )
    .run(rateKey)
  return true
}

export function startDeviceEnrollment(input: {
  unitCode: string
  label?: string
  rateKey: string
}): { device: EnrolledDevice; pairingCode: string } {
  if (!consumePairingRate(input.rateKey)) {
    throw new Error("RATE_LIMITED")
  }

  const id = createDeviceId()
  const pairingCode = createPairingCode()
  const expires = new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString()
  const label = input.label?.trim() || `입구 전광판 ${input.unitCode}`

  getDb()
    .prepare(
      `INSERT INTO display_enrolled_devices (
         id, label, unit_code, status, pairing_code_hash, pairing_expires_at
       ) VALUES (?, ?, ?, 'pending', ?, ?)`,
    )
    .run(id, label, input.unitCode, hashSecret(pairingCode), expires)

  writeAudit(id, "enroll_start", "device", input.unitCode)
  return { device: mapDevice(getDeviceRow(id)!), pairingCode }
}

export function getEnrollmentPublic(id: string): EnrolledDevice | null {
  const row = getDeviceRow(id)
  return row ? mapDevice(row) : null
}

export function approveEnrolledDevice(id: string): EnrolledDevice {
  const row = getDeviceRow(id)
  if (!row) throw new Error("기기를 찾을 수 없습니다.")
  if (row.status === "revoked") throw new Error("폐기된 기기는 승인할 수 없습니다.")

  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET status = 'approved', updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(id)
  writeAudit(id, "approve", "admin")
  return mapDevice(getDeviceRow(id)!)
}

export function renameEnrolledDevice(id: string, label: string): EnrolledDevice {
  const trimmed = label.trim()
  if (!trimmed) throw new Error("기기 이름이 필요합니다.")
  const row = getDeviceRow(id)
  if (!row) throw new Error("기기를 찾을 수 없습니다.")
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET label = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(trimmed, id)
  writeAudit(id, "rename", "admin", trimmed)
  return mapDevice(getDeviceRow(id)!)
}

export function revokeEnrolledDevice(id: string): EnrolledDevice {
  const row = getDeviceRow(id)
  if (!row) throw new Error("기기를 찾을 수 없습니다.")
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET status = 'revoked',
           credential_hash = NULL,
           credential_expires_at = NULL,
           pairing_code_hash = NULL,
           updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(id)
  writeAudit(id, "revoke", "admin")
  return mapDevice(getDeviceRow(id)!)
}

export function reenrollDevice(id: string): {
  device: EnrolledDevice
  pairingCode: string
} {
  const row = getDeviceRow(id)
  if (!row) throw new Error("기기를 찾을 수 없습니다.")
  const pairingCode = createPairingCode()
  const expires = new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString()
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET status = 'pending',
           pairing_code_hash = ?,
           pairing_expires_at = ?,
           pairing_attempts = 0,
           credential_hash = NULL,
           credential_expires_at = NULL,
           credential_claimed = 0,
           updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(hashSecret(pairingCode), expires, id)
  writeAudit(id, "reenroll", "admin")
  return { device: mapDevice(getDeviceRow(id)!), pairingCode }
}

export function claimApprovedCredential(input: {
  deviceId: string
  pairingCode: string
}): { credential: string; expiresAt: string; pending?: boolean } {
  const row = getDeviceRow(input.deviceId)
  if (!row) throw new Error("PAIRING_INVALID")

  const code = normalizePairingCode(input.pairingCode)
  const expired =
    !row.pairing_expires_at || Date.parse(row.pairing_expires_at) < Date.now()

  if (row.status !== "approved" && row.status !== "pending") {
    throw new Error("PAIRING_INVALID")
  }

  if (expired || !secretsMatch(code, row.pairing_code_hash)) {
    const attempts = row.pairing_attempts + 1
    getDb()
      .prepare(
        `UPDATE display_enrolled_devices
         SET pairing_attempts = ?,
             pairing_code_hash = CASE WHEN ? >= ? THEN NULL ELSE pairing_code_hash END,
             updated_at = datetime('now')
         WHERE id = ?`,
      )
      .run(attempts, attempts, PAIRING_MAX_ATTEMPTS, row.id)
    writeAudit(row.id, "pairing_fail", "device")
    throw new Error(attempts >= PAIRING_MAX_ATTEMPTS ? "PAIRING_LOCKED" : "PAIRING_INVALID")
  }

  if (row.status !== "approved") {
    return { credential: "", expiresAt: "", pending: true } as {
      credential: string
      expiresAt: string
      pending?: boolean
    }
  }

  if (row.credential_claimed === 1 && row.credential_hash) {
    throw new Error("PAIRING_USED")
  }

  const credential = createDeviceCredential()
  const expiresAt = new Date(
    Date.now() + DEVICE_CREDENTIAL_TTL_SEC * 1000,
  ).toISOString()

  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET credential_hash = ?,
           credential_expires_at = ?,
           credential_claimed = 1,
           pairing_code_hash = NULL,
           pairing_expires_at = NULL,
           last_seen_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(hashSecret(credential), expiresAt, row.id)

  writeAudit(row.id, "claim", "device")
  return { credential, expiresAt }
}

export function authenticateDeviceCredential(
  credential: string | undefined,
): EnrolledDevice | null {
  if (!credential) return null
  const hash = hashSecret(credential)
  const row = getDb()
    .prepare(
      `SELECT * FROM display_enrolled_devices WHERE credential_hash = ?`,
    )
    .get(hash) as DeviceRow | undefined
  if (!row) return null
  if (row.status !== "approved") return null
  if (
    row.credential_expires_at &&
    Date.parse(row.credential_expires_at) < Date.now()
  ) {
    return null
  }

  const nextExpiry = new Date(
    Date.now() + DEVICE_CREDENTIAL_TTL_SEC * 1000,
  ).toISOString()
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET last_seen_at = datetime('now'),
           credential_expires_at = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(nextExpiry, row.id)

  return mapDevice(getDeviceRow(row.id)!)
}

export function expirePairingForTests(id: string): void {
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET pairing_expires_at = ?
       WHERE id = ?`,
    )
    .run(new Date(Date.now() - 1000).toISOString(), id)
}
