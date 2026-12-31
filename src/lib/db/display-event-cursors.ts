import { getDb } from "./sqlite"

export type DisplayEventCursor = {
  display_unit_id: number
  last_event_id: string | null
  last_cursor: string | null
  updated_at: string
}

export function getEventCursor(unitId: number, source: "mock" | "live"): DisplayEventCursor {
  const row = getDb()
    .prepare(
      `SELECT display_unit_id, last_event_id, last_cursor, updated_at
       FROM display_event_cursors_v2 WHERE display_unit_id = ? AND source = ?`,
    )
    .get(unitId, source) as DisplayEventCursor | undefined

  return (
    row ?? {
      display_unit_id: unitId,
      last_event_id: null,
      last_cursor: null,
      updated_at: new Date().toISOString(),
    }
  )
}

export function saveEventCursor(
  unitId: number,
  source: "mock" | "live",
  lastEventId: string | null,
  lastCursor: string | null,
): DisplayEventCursor {
  getDb()
    .prepare(
      `INSERT INTO display_event_cursors_v2 (
         display_unit_id, source, last_event_id, last_cursor, updated_at
       ) VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(display_unit_id, source) DO UPDATE SET
         last_event_id = excluded.last_event_id,
         last_cursor = excluded.last_cursor,
         updated_at = datetime('now')`,
    )
    .run(unitId, source, lastEventId, lastCursor)
  return getEventCursor(unitId, source)
}
