import { getDb } from "./sqlite"
import {
  createDeviceCredential,
  createDeviceId,
  createPairingCode,
  DEVICE_CREDENTIAL_TTL_SEC,
  hashSecret,
  normalizePairingCode,
  PAIRING_CODE_LENGTH,
  PAIRING_CODE_TTL_MS,
  PAIRING_MAX_ATTEMPTS,
  PAIRING_RATE_MAX,
  PAIRING_RATE_WINDOW_MS,
  PENDING_MAX_PER_CLIENT,
  PENDING_MAX_PER_UNIT,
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
  client_hint: string | null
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
  client_hint: string | null
  client_key: string | null
  created_at: string
  updated_at: string
}

function nowIso(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString()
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
    client_hint: row.client_hint,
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

function isPairingExpired(expiresAt: string | null, nowMs = Date.now()): boolean {
  if (!expiresAt) return true
  const expires = Date.parse(expiresAt)
  return !Number.isFinite(expires) || expires < nowMs
}

export function purgeExpiredPendingEnrollments(nowMs = Date.now()): number {
  const expired = getDb()
    .prepare(
      `SELECT id FROM display_enrolled_devices
       WHERE status = 'pending'
         AND (pairing_expires_at IS NULL OR pairing_expires_at < ?)`,
    )
    .all(nowIso(nowMs)) as Array<{ id: string }>

  if (expired.length === 0) return 0

  const remove = getDb().prepare(
    `DELETE FROM display_enrolled_devices WHERE id = ? AND status = 'pending'`,
  )
  for (const row of expired) {
    remove.run(row.id)
    writeAudit(row.id, "pending_expired", "system")
  }
  return expired.length
}

function countPending(whereSql: string, value: string): number {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS count FROM display_enrolled_devices
       WHERE status = 'pending' AND ${whereSql}`,
    )
    .get(value) as { count: number }
  return row.count
}

function assertPendingCapacity(unitCode: string, clientKey: string): void {
  if (countPending("unit_code = ?", unitCode) >= PENDING_MAX_PER_UNIT) {
    throw new Error("PENDING_CAP")
  }
  if (countPending("client_key = ?", clientKey) >= PENDING_MAX_PER_CLIENT) {
    throw new Error("PENDING_CAP")
  }
}

export function listEnrolledDevices(): EnrolledDevice[] {
  purgeExpiredPendingEnrollments()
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
      .run(rateKey, nowIso(nowMs))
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
      .run(nowIso(nowMs), rateKey)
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
  clientKey?: string
  clientHint?: string
}): { device: EnrolledDevice; pairingCode: string } {
  purgeExpiredPendingEnrollments()
  const clientKey = input.clientKey?.trim() || input.rateKey
  assertPendingCapacity(input.unitCode, clientKey)
  if (!consumePairingRate(input.rateKey)) {
    throw new Error("RATE_LIMITED")
  }

  const id = createDeviceId()
  const pairingCode = createPairingCode()
  const expires = nowIso(Date.now() + PAIRING_CODE_TTL_MS)
  const createdAt = nowIso()
  const label = input.label?.trim() || `입구 전광판 ${input.unitCode}`
  const clientHint = input.clientHint?.trim() || "알 수 없는 브라우저"

  getDb()
    .prepare(
      `INSERT INTO display_enrolled_devices (
         id, label, unit_code, status, pairing_code_hash, pairing_expires_at,
         client_hint, client_key, created_at, updated_at
       ) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      label,
      input.unitCode,
      hashSecret(pairingCode),
      expires,
      clientHint,
      clientKey,
      createdAt,
      createdAt,
    )

  writeAudit(id, "enroll_start", "device", input.unitCode)
  return { device: mapDevice(getDeviceRow(id)!), pairingCode }
}

export function getEnrollmentPublic(id: string): EnrolledDevice | null {
  const row = getDeviceRow(id)
  return row ? mapDevice(row) : null
}

function findPendingByPairingCode(pairingCode: string): DeviceRow | null {
  const rows = getDb()
    .prepare(
      `SELECT * FROM display_enrolled_devices
       WHERE status = 'pending' AND pairing_code_hash = ?`,
    )
    .all(hashSecret(pairingCode)) as DeviceRow[]
  if (rows.length !== 1) return null
  return rows[0] ?? null
}

export function approveDeviceByPairingCode(input: {
  pairingCode: string
  unitCode: string
  label?: string
  rateKey?: string
}): EnrolledDevice {
  if (input.rateKey && !consumePairingRate(input.rateKey)) {
    throw new Error("RATE_LIMITED")
  }

  const code = normalizePairingCode(input.pairingCode)
  if (code.length !== PAIRING_CODE_LENGTH) {
    throw new Error("등록 코드가 일치하지 않습니다.")
  }

  const row = findPendingByPairingCode(code)
  if (!row || !secretsMatch(code, row.pairing_code_hash)) {
    purgeExpiredPendingEnrollments()
    throw new Error("등록 코드가 일치하지 않습니다.")
  }
  if (isPairingExpired(row.pairing_expires_at)) {
    purgeExpiredPendingEnrollments()
    throw new Error("등록 코드가 만료되었습니다. 입구 PC에서 새 코드를 확인하세요.")
  }
  purgeExpiredPendingEnrollments()
  if (row.unit_code !== input.unitCode) {
    throw new Error("선택한 전광판과 등록 요청의 화면이 다릅니다.")
  }

  const label = input.label?.trim() || row.label
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET status = 'approved',
           label = ?,
           updated_at = ?
       WHERE id = ?`,
    )
    .run(label, nowIso(), row.id)
  writeAudit(row.id, "approve", "admin", input.unitCode)
  return mapDevice(getDeviceRow(row.id)!)
}

export function renameEnrolledDevice(id: string, label: string): EnrolledDevice {
  const trimmed = label.trim()
  if (!trimmed) throw new Error("기기 이름이 필요합니다.")
  const row = getDeviceRow(id)
  if (!row) throw new Error("기기를 찾을 수 없습니다.")
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET label = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(trimmed, nowIso(), id)
  writeAudit(id, "rename", "admin", trimmed)
  return mapDevice(getDeviceRow(id)!)
}

export function deletePendingEnrollment(id: string): void {
  const row = getDeviceRow(id)
  if (!row) throw new Error("기기를 찾을 수 없습니다.")
  if (row.status !== "pending") {
    throw new Error("대기 중인 등록 요청만 삭제할 수 있습니다.")
  }
  getDb()
    .prepare(
      `DELETE FROM display_enrolled_devices WHERE id = ? AND status = 'pending'`,
    )
    .run(id)
  writeAudit(id, "pending_delete", "admin")
}

export function deleteAllPendingEnrollments(): number {
  purgeExpiredPendingEnrollments()
  const pending = getDb()
    .prepare(
      `SELECT id FROM display_enrolled_devices WHERE status = 'pending'`,
    )
    .all() as Array<{ id: string }>
  for (const row of pending) {
    deletePendingEnrollment(row.id)
  }
  writeAudit(null, "pending_delete_all", "admin", String(pending.length))
  return pending.length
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
           pairing_expires_at = NULL,
           updated_at = ?
       WHERE id = ?`,
    )
    .run(nowIso(), id)
  writeAudit(id, "revoke", "admin")
  return mapDevice(getDeviceRow(id)!)
}

export function reenrollDevice(id: string): EnrolledDevice {
  const revoked = revokeEnrolledDevice(id)
  writeAudit(id, "reenroll", "admin", "credential_revoked_new_code_required")
  return revoked
}

export function claimApprovedCredential(input: {
  deviceId: string
  pairingCode: string
}): { credential: string; expiresAt: string; pending?: boolean } {
  const row = getDeviceRow(input.deviceId)
  if (!row) throw new Error("PAIRING_INVALID")

  const code = normalizePairingCode(input.pairingCode)
  const expired = isPairingExpired(row.pairing_expires_at)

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
             updated_at = ?
         WHERE id = ?`,
      )
      .run(attempts, attempts, PAIRING_MAX_ATTEMPTS, nowIso(), row.id)
    writeAudit(row.id, "pairing_fail", "device")
    throw new Error(attempts >= PAIRING_MAX_ATTEMPTS ? "PAIRING_LOCKED" : "PAIRING_INVALID")
  }

  if (row.status !== "approved") {
    return { credential: "", expiresAt: "", pending: true }
  }

  if (row.credential_claimed === 1 && row.credential_hash) {
    throw new Error("PAIRING_USED")
  }

  const credential = createDeviceCredential()
  const expiresAt = nowIso(Date.now() + DEVICE_CREDENTIAL_TTL_SEC * 1000)

  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET credential_hash = ?,
           credential_expires_at = ?,
           credential_claimed = 1,
           pairing_code_hash = NULL,
           pairing_expires_at = NULL,
           last_seen_at = ?,
           updated_at = ?
       WHERE id = ?`,
    )
    .run(hashSecret(credential), expiresAt, nowIso(), nowIso(), row.id)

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

  const seenAt = nowIso()
  const nextExpiry = nowIso(Date.now() + DEVICE_CREDENTIAL_TTL_SEC * 1000)
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET last_seen_at = ?,
           credential_expires_at = ?,
           updated_at = ?
       WHERE id = ?`,
    )
    .run(seenAt, nextExpiry, seenAt, row.id)

  return mapDevice(getDeviceRow(row.id)!)
}

export function expirePairingForTests(id: string): void {
  getDb()
    .prepare(
      `UPDATE display_enrolled_devices
       SET pairing_expires_at = ?
       WHERE id = ?`,
    )
    .run(nowIso(Date.now() - 1000), id)
}
