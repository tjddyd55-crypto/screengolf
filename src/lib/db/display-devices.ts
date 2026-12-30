import { getDb } from "./sqlite"

export const DEVICE_OFFLINE_AFTER_MS = 45_000
export const MAX_PENDING_COMMANDS = 20

export type DisplayDeviceHeartbeat = {
  device_id: string
  unit_code: string
  screen: string | null
  mode: string | null
  last_data_at: string | null
  last_heartbeat_at: string
  client_version: string | null
  last_error: string | null
  reconnecting: boolean
  updated_at: string
}

export type DisplayDeviceCommand = {
  id: number
  device_id: string
  command_type: "refresh" | "rotate_qr"
  created_at: string
  acked_at: string | null
}

type HeartbeatRow = Omit<DisplayDeviceHeartbeat, "reconnecting"> & {
  reconnecting: number
}

function mapHeartbeat(row: HeartbeatRow): DisplayDeviceHeartbeat {
  return { ...row, reconnecting: row.reconnecting === 1 }
}

export function upsertDeviceHeartbeat(input: {
  deviceId: string
  unitCode: string
  screen?: string | null
  mode?: string | null
  lastDataAt?: string | null
  clientVersion?: string | null
  lastError?: string | null
  reconnecting?: boolean
}): DisplayDeviceHeartbeat {
  getDb()
    .prepare(
      `INSERT INTO display_device_heartbeats (
         device_id, unit_code, screen, mode, last_data_at, last_heartbeat_at,
         client_version, last_error, reconnecting, updated_at
       ) VALUES (?, ?, ?, ?, ?, datetime('now'), ?, ?, ?, datetime('now'))
       ON CONFLICT(device_id) DO UPDATE SET
         unit_code = excluded.unit_code,
         screen = excluded.screen,
         mode = excluded.mode,
         last_data_at = excluded.last_data_at,
         last_heartbeat_at = datetime('now'),
         client_version = excluded.client_version,
         last_error = excluded.last_error,
         reconnecting = excluded.reconnecting,
         updated_at = datetime('now')`,
    )
    .run(
      input.deviceId,
      input.unitCode,
      input.screen ?? null,
      input.mode ?? null,
      input.lastDataAt ?? null,
      input.clientVersion ?? null,
      input.lastError ?? null,
      input.reconnecting ? 1 : 0,
    )

  return getDeviceHeartbeat(input.deviceId)!
}

export function getDeviceHeartbeat(
  deviceId: string,
): DisplayDeviceHeartbeat | null {
  const row = getDb()
    .prepare(
      `SELECT device_id, unit_code, screen, mode, last_data_at, last_heartbeat_at,
              client_version, last_error, reconnecting, updated_at
       FROM display_device_heartbeats WHERE device_id = ?`,
    )
    .get(deviceId) as HeartbeatRow | undefined
  return row ? mapHeartbeat(row) : null
}

export function listDeviceHeartbeats(): DisplayDeviceHeartbeat[] {
  const rows = getDb()
    .prepare(
      `SELECT device_id, unit_code, screen, mode, last_data_at, last_heartbeat_at,
              client_version, last_error, reconnecting, updated_at
       FROM display_device_heartbeats
       ORDER BY unit_code ASC, device_id ASC`,
    )
    .all() as HeartbeatRow[]
  return rows.map(mapHeartbeat)
}

export function isDeviceOnline(
  heartbeat: DisplayDeviceHeartbeat,
  nowMs = Date.now(),
): boolean {
  const parsed = Date.parse(
    heartbeat.last_heartbeat_at.includes("T")
      ? heartbeat.last_heartbeat_at
      : `${heartbeat.last_heartbeat_at.replace(" ", "T")}Z`,
  )
  if (Number.isNaN(parsed)) return false
  return nowMs - parsed <= DEVICE_OFFLINE_AFTER_MS
}

export function enqueueDeviceCommand(
  deviceId: string,
  commandType: "refresh" | "rotate_qr",
): DisplayDeviceCommand {
  const pending = getDb()
    .prepare(
      `SELECT COUNT(*) AS count FROM display_device_commands
       WHERE device_id = ? AND acked_at IS NULL`,
    )
    .get(deviceId) as { count: number }

  if (pending.count >= MAX_PENDING_COMMANDS) {
    getDb()
      .prepare(
        `DELETE FROM display_device_commands
         WHERE id IN (
           SELECT id FROM display_device_commands
           WHERE device_id = ? AND acked_at IS NULL
           ORDER BY id ASC LIMIT 1
         )`,
      )
      .run(deviceId)
  }

  const result = getDb()
    .prepare(
      `INSERT INTO display_device_commands (device_id, command_type)
       VALUES (?, ?)`,
    )
    .run(deviceId, commandType)

  return getDb()
    .prepare(
      `SELECT id, device_id, command_type, created_at, acked_at
       FROM display_device_commands WHERE id = ?`,
    )
    .get(Number(result.lastInsertRowid)) as DisplayDeviceCommand
}

export function listPendingDeviceCommands(
  deviceId: string,
): DisplayDeviceCommand[] {
  return getDb()
    .prepare(
      `SELECT id, device_id, command_type, created_at, acked_at
       FROM display_device_commands
       WHERE device_id = ? AND acked_at IS NULL
       ORDER BY id ASC`,
    )
    .all(deviceId) as DisplayDeviceCommand[]
}

export function ackDeviceCommands(deviceId: string, ids: number[]): void {
  if (ids.length === 0) return
  const stmt = getDb().prepare(
    `UPDATE display_device_commands
     SET acked_at = datetime('now')
     WHERE device_id = ? AND id = ? AND acked_at IS NULL`,
  )
  const run = getDb().transaction(() => {
    for (const id of ids) stmt.run(deviceId, id)
  })
  run()
}
