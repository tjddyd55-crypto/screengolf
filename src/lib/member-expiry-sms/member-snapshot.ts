import { getDb } from "@/lib/db/sqlite"
import type { ExpirySmsMemberSnapshot } from "@/lib/member-expiry-sms/eligibility"
import { parseIsoDate } from "@/lib/member-expiry-sms/kst"

type MemberRow = {
  id: number
  name: string
  nickname: string | null
  phone: string | null
  plan_type_id: number | null
  plan_name: string | null
  expires_at: string | null
  is_active: number
  expiry_sms_opt_out: number | null
}

const SNAPSHOT_SELECT = `
  SELECT m.id, m.name, m.nickname, m.phone, m.plan_type_id,
         pt.name AS plan_name, m.expires_at, m.is_active,
         COALESCE(m.expiry_sms_opt_out, 0) AS expiry_sms_opt_out
  FROM store_members m
  LEFT JOIN store_plan_types pt ON pt.id = m.plan_type_id
`

function mapSnapshot(row: MemberRow): ExpirySmsMemberSnapshot {
  return {
    id: row.id,
    name: row.name,
    nickname: row.nickname,
    phone: row.phone,
    plan_type_id: row.plan_type_id,
    plan_name: row.plan_name,
    expires_at: parseIsoDate(row.expires_at),
    is_active: row.is_active === 1,
    expiry_sms_opt_out: (row.expiry_sms_opt_out ?? 0) === 1,
  }
}

export function getExpirySmsMemberSnapshot(
  memberId: number,
): ExpirySmsMemberSnapshot | null {
  const row = getDb()
    .prepare(`${SNAPSHOT_SELECT} WHERE m.id = ?`)
    .get(memberId) as MemberRow | undefined
  return row ? mapSnapshot(row) : null
}

export function listExpirySmsMemberSnapshots(): ExpirySmsMemberSnapshot[] {
  const rows = getDb()
    .prepare(`${SNAPSHOT_SELECT} ORDER BY m.id ASC`)
    .all() as MemberRow[]
  return rows.map(mapSnapshot)
}

export function setMemberExpirySmsOptOut(
  memberId: number,
  optOut: boolean,
): void {
  getDb()
    .prepare(
      `UPDATE store_members
       SET expiry_sms_opt_out = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(optOut ? 1 : 0, memberId)
}
