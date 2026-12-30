import { getDb } from "@/lib/db/sqlite"
import type {
  ExclusionReason,
  OffsetKind,
  SendStatus,
} from "@/lib/member-expiry-sms/constants"

export type MemberExpirySmsSettings = {
  enabled: boolean
  bank_name: string
  account_number: string
  account_holder: string
  store_name: string
  store_phone: string
  catch_up_grace_minutes: number
  send_window_start_hour: number
  send_window_start_minute: number
  send_window_end_hour: number
  send_window_end_minute: number
  sms_unit_price: number | null
  lms_unit_price: number | null
  updated_at: string
}

export type MemberExpirySmsRule = {
  id: number
  name: string
  enabled: boolean
  offset_kind: OffsetKind
  offset_days: number
  send_hour: number
  send_minute: number
  target_all_plans: boolean
  plan_type_ids: number[]
  message_template: string
  sort_order: number
  created_at: string
  updated_at: string
}

export type MemberExpirySmsPlanSetting = {
  plan_type_id: number
  plan_name: string
  extension_amount: number | null
  message_template: string | null
}

export type MemberExpirySmsSend = {
  id: number
  member_id: number
  expiry_date: string
  rule_id: number
  status: SendStatus
  phone: string | null
  member_name: string | null
  plan_name: string | null
  rule_name: string | null
  message_body: string | null
  message_type: string | null
  exclusion_reason: string | null
  error_code: string | null
  error_message: string | null
  provider_message_id: string | null
  dry_run: boolean
  claimed_at: string | null
  sent_at: string | null
  created_at: string
  updated_at: string
}

export type MemberExpirySmsLog = {
  id: number
  send_id: number | null
  member_id: number | null
  expiry_date: string | null
  rule_id: number | null
  status: SendStatus | "test"
  phone: string | null
  member_name: string | null
  plan_name: string | null
  rule_name: string | null
  message_body: string | null
  message_type: string | null
  exclusion_reason: string | null
  error_code: string | null
  error_message: string | null
  provider_message_id: string | null
  dry_run: boolean
  created_at: string
}

type SettingsRow = {
  enabled: number
  bank_name: string
  account_number: string
  account_holder: string
  store_name: string
  store_phone: string
  catch_up_grace_minutes: number
  send_window_start_hour: number
  send_window_start_minute: number
  send_window_end_hour: number
  send_window_end_minute: number
  sms_unit_price: number | null
  lms_unit_price: number | null
  updated_at: string
}

type RuleRow = {
  id: number
  name: string
  enabled: number
  offset_kind: OffsetKind
  offset_days: number
  send_hour: number
  send_minute: number
  target_all_plans: number
  message_template: string
  sort_order: number
  created_at: string
  updated_at: string
}

function mapSettings(row: SettingsRow): MemberExpirySmsSettings {
  return {
    ...row,
    enabled: row.enabled === 1,
  }
}

function listRulePlanIds(ruleId: number): number[] {
  const rows = getDb()
    .prepare(
      `SELECT plan_type_id FROM member_expiry_sms_rule_plans
       WHERE rule_id = ? ORDER BY plan_type_id ASC`,
    )
    .all(ruleId) as Array<{ plan_type_id: number }>
  return rows.map((row) => row.plan_type_id)
}

function mapRule(row: RuleRow): MemberExpirySmsRule {
  return {
    ...row,
    enabled: row.enabled === 1,
    target_all_plans: row.target_all_plans === 1,
    plan_type_ids: listRulePlanIds(row.id),
  }
}

const RULE_SELECT = `
  SELECT id, name, enabled, offset_kind, offset_days, send_hour, send_minute,
         target_all_plans, message_template, sort_order, created_at, updated_at
  FROM member_expiry_sms_rules
`

const SEND_SELECT = `
  SELECT id, member_id, expiry_date, rule_id, status, phone, member_name,
         plan_name, rule_name, message_body, message_type, exclusion_reason,
         error_code, error_message, provider_message_id, dry_run, claimed_at,
         sent_at, created_at, updated_at
  FROM member_expiry_sms_sends
`

export function getMemberExpirySmsSettings(): MemberExpirySmsSettings {
  const row = getDb()
    .prepare(
      `SELECT enabled, bank_name, account_number, account_holder, store_name,
              store_phone, catch_up_grace_minutes,
              send_window_start_hour, send_window_start_minute,
              send_window_end_hour, send_window_end_minute,
              sms_unit_price, lms_unit_price, updated_at
       FROM member_expiry_sms_settings WHERE id = 1`,
    )
    .get() as SettingsRow
  return mapSettings(row)
}

export function updateMemberExpirySmsSettings(
  input: Partial<{
    enabled: boolean
    bank_name: string
    account_number: string
    account_holder: string
    store_name: string
    store_phone: string
    catch_up_grace_minutes: number
    send_window_start_hour: number
    send_window_start_minute: number
    send_window_end_hour: number
    send_window_end_minute: number
    sms_unit_price: number | null
    lms_unit_price: number | null
  }>,
): MemberExpirySmsSettings {
  const current = getMemberExpirySmsSettings()
  getDb()
    .prepare(
      `UPDATE member_expiry_sms_settings
       SET enabled = ?, bank_name = ?, account_number = ?, account_holder = ?,
           store_name = ?, store_phone = ?, catch_up_grace_minutes = ?,
           send_window_start_hour = ?, send_window_start_minute = ?,
           send_window_end_hour = ?, send_window_end_minute = ?,
           sms_unit_price = ?, lms_unit_price = ?, updated_at = datetime('now')
       WHERE id = 1`,
    )
    .run(
      (input.enabled ?? current.enabled) ? 1 : 0,
      input.bank_name ?? current.bank_name,
      input.account_number ?? current.account_number,
      input.account_holder ?? current.account_holder,
      input.store_name ?? current.store_name,
      input.store_phone ?? current.store_phone,
      input.catch_up_grace_minutes ?? current.catch_up_grace_minutes,
      input.send_window_start_hour ?? current.send_window_start_hour,
      input.send_window_start_minute ?? current.send_window_start_minute,
      input.send_window_end_hour ?? current.send_window_end_hour,
      input.send_window_end_minute ?? current.send_window_end_minute,
      input.sms_unit_price !== undefined
        ? input.sms_unit_price
        : current.sms_unit_price,
      input.lms_unit_price !== undefined
        ? input.lms_unit_price
        : current.lms_unit_price,
    )
  return getMemberExpirySmsSettings()
}

export function listMemberExpirySmsRules(): MemberExpirySmsRule[] {
  const rows = getDb()
    .prepare(`${RULE_SELECT} ORDER BY sort_order ASC, id ASC`)
    .all() as RuleRow[]
  return rows.map(mapRule)
}

export function getMemberExpirySmsRule(id: number): MemberExpirySmsRule | null {
  const row = getDb()
    .prepare(`${RULE_SELECT} WHERE id = ?`)
    .get(id) as RuleRow | undefined
  return row ? mapRule(row) : null
}

function replaceRulePlans(
  ruleId: number,
  targetAllPlans: boolean,
  planTypeIds: number[],
): void {
  const db = getDb()
  db.prepare("DELETE FROM member_expiry_sms_rule_plans WHERE rule_id = ?").run(
    ruleId,
  )
  if (targetAllPlans) return
  const insert = db.prepare(
    `INSERT INTO member_expiry_sms_rule_plans (rule_id, plan_type_id)
     VALUES (?, ?)`,
  )
  for (const planTypeId of planTypeIds) {
    insert.run(ruleId, planTypeId)
  }
}

export function createMemberExpirySmsRule(input: {
  name: string
  enabled: boolean
  offset_kind: OffsetKind
  offset_days: number
  send_hour: number
  send_minute: number
  target_all_plans: boolean
  plan_type_ids: number[]
  message_template: string
}): MemberExpirySmsRule {
  const maxSort = getDb()
    .prepare(
      "SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM member_expiry_sms_rules",
    )
    .get() as { max_order: number }

  const result = getDb()
    .prepare(
      `INSERT INTO member_expiry_sms_rules (
         name, enabled, offset_kind, offset_days, send_hour, send_minute,
         target_all_plans, message_template, sort_order
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.name,
      input.enabled ? 1 : 0,
      input.offset_kind,
      input.offset_days,
      input.send_hour,
      input.send_minute,
      input.target_all_plans ? 1 : 0,
      input.message_template,
      maxSort.max_order + 1,
    )

  const id = Number(result.lastInsertRowid)
  replaceRulePlans(id, input.target_all_plans, input.plan_type_ids)
  const rule = getMemberExpirySmsRule(id)
  if (!rule) throw new Error("규칙 생성 후 조회에 실패했습니다.")
  return rule
}

export function updateMemberExpirySmsRule(
  id: number,
  input: Partial<{
    name: string
    enabled: boolean
    offset_kind: OffsetKind
    offset_days: number
    send_hour: number
    send_minute: number
    target_all_plans: boolean
    plan_type_ids: number[]
    message_template: string
  }>,
): MemberExpirySmsRule | null {
  const current = getMemberExpirySmsRule(id)
  if (!current) return null

  const targetAll = input.target_all_plans ?? current.target_all_plans
  getDb()
    .prepare(
      `UPDATE member_expiry_sms_rules
       SET name = ?, enabled = ?, offset_kind = ?, offset_days = ?,
           send_hour = ?, send_minute = ?, target_all_plans = ?,
           message_template = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(
      input.name ?? current.name,
      (input.enabled ?? current.enabled) ? 1 : 0,
      input.offset_kind ?? current.offset_kind,
      input.offset_days ?? current.offset_days,
      input.send_hour ?? current.send_hour,
      input.send_minute ?? current.send_minute,
      targetAll ? 1 : 0,
      input.message_template ?? current.message_template,
      id,
    )

  if (input.plan_type_ids || input.target_all_plans !== undefined) {
    replaceRulePlans(
      id,
      targetAll,
      input.plan_type_ids ?? current.plan_type_ids,
    )
  }
  return getMemberExpirySmsRule(id)
}

export function deleteMemberExpirySmsRule(id: number): boolean {
  const db = getDb()
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM member_expiry_sms_rule_plans WHERE rule_id = ?").run(
      id,
    )
    const result = db
      .prepare("DELETE FROM member_expiry_sms_rules WHERE id = ?")
      .run(id)
    return result.changes > 0
  })
  return tx()
}

export function listMemberExpirySmsPlanSettings(): MemberExpirySmsPlanSetting[] {
  return getDb()
    .prepare(
      `SELECT pt.id AS plan_type_id, pt.name AS plan_name,
              ps.extension_amount, ps.message_template
       FROM store_plan_types pt
       LEFT JOIN member_expiry_sms_plan_settings ps ON ps.plan_type_id = pt.id
       ORDER BY pt.sort_order ASC, pt.id ASC`,
    )
    .all() as MemberExpirySmsPlanSetting[]
}

export function upsertMemberExpirySmsPlanSetting(input: {
  plan_type_id: number
  extension_amount: number | null
  message_template: string | null
}): void {
  getDb()
    .prepare(
      `INSERT INTO member_expiry_sms_plan_settings (
         plan_type_id, extension_amount, message_template, updated_at
       ) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(plan_type_id) DO UPDATE SET
         extension_amount = excluded.extension_amount,
         message_template = excluded.message_template,
         updated_at = datetime('now')`,
    )
    .run(input.plan_type_id, input.extension_amount, input.message_template)
}

export function getPlanExtensionAmount(planTypeId: number | null): number | null {
  if (planTypeId == null) return null
  const row = getDb()
    .prepare(
      `SELECT extension_amount FROM member_expiry_sms_plan_settings
       WHERE plan_type_id = ?`,
    )
    .get(planTypeId) as { extension_amount: number | null } | undefined
  return row?.extension_amount ?? null
}

export function getPlanMessageTemplate(
  planTypeId: number | null,
): string | null {
  if (planTypeId == null) return null
  const row = getDb()
    .prepare(
      `SELECT message_template FROM member_expiry_sms_plan_settings
       WHERE plan_type_id = ?`,
    )
    .get(planTypeId) as { message_template: string | null } | undefined
  const template = row?.message_template?.trim()
  return template ? template : null
}

export function claimMemberExpirySmsSend(input: {
  memberId: number
  expiryDate: string
  ruleId: number
  phone: string | null
  memberName: string
  planName: string | null
  ruleName: string
}): MemberExpirySmsSend | null {
  try {
    const result = getDb()
      .prepare(
        `INSERT INTO member_expiry_sms_sends (
           member_id, expiry_date, rule_id, status, phone, member_name,
           plan_name, rule_name, claimed_at
         ) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, datetime('now'))`,
      )
      .run(
        input.memberId,
        input.expiryDate,
        input.ruleId,
        input.phone,
        input.memberName,
        input.planName,
        input.ruleName,
      )
    return getMemberExpirySmsSend(Number(result.lastInsertRowid))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes("UNIQUE")) return null
    throw error
  }
}

export function getMemberExpirySmsSend(id: number): MemberExpirySmsSend | null {
  const row = getDb()
    .prepare(`${SEND_SELECT} WHERE id = ?`)
    .get(id) as
    | (Omit<MemberExpirySmsSend, "dry_run"> & { dry_run: number })
    | undefined
  if (!row) return null
  return { ...row, dry_run: row.dry_run === 1 }
}

export function getMemberExpirySmsSendByKey(input: {
  memberId: number
  expiryDate: string
  ruleId: number
}): MemberExpirySmsSend | null {
  const row = getDb()
    .prepare(
      `${SEND_SELECT} WHERE member_id = ? AND expiry_date = ? AND rule_id = ?`,
    )
    .get(input.memberId, input.expiryDate, input.ruleId) as
    | (Omit<MemberExpirySmsSend, "dry_run"> & { dry_run: number })
    | undefined
  if (!row) return null
  return { ...row, dry_run: row.dry_run === 1 }
}

export function updateMemberExpirySmsSend(
  id: number,
  input: {
    status: SendStatus
    messageBody?: string | null
    messageType?: string | null
    exclusionReason?: string | null
    errorCode?: string | null
    errorMessage?: string | null
    providerMessageId?: string | null
    dryRun?: boolean
    phone?: string | null
  },
): void {
  getDb()
    .prepare(
      `UPDATE member_expiry_sms_sends
       SET status = ?,
           message_body = COALESCE(?, message_body),
           message_type = COALESCE(?, message_type),
           exclusion_reason = ?,
           error_code = ?,
           error_message = ?,
           provider_message_id = COALESCE(?, provider_message_id),
           dry_run = COALESCE(?, dry_run),
           phone = COALESCE(?, phone),
           sent_at = CASE WHEN ? IN ('sent', 'failed', 'unknown') THEN datetime('now') ELSE sent_at END,
           updated_at = datetime('now')
       WHERE id = ?`,
    )
    .run(
      input.status,
      input.messageBody ?? null,
      input.messageType ?? null,
      input.exclusionReason ?? null,
      input.errorCode ?? null,
      input.errorMessage ?? null,
      input.providerMessageId ?? null,
      input.dryRun == null ? null : input.dryRun ? 1 : 0,
      input.phone ?? null,
      input.status,
      id,
    )
}

export function releasePendingMemberExpirySmsSend(id: number): boolean {
  const result = getDb()
    .prepare(
      `DELETE FROM member_expiry_sms_sends
       WHERE id = ? AND status = 'pending'`,
    )
    .run(id)
  return result.changes === 1
}

export function reclaimFailedOrUnknownSend(id: number): boolean {
  const result = getDb()
    .prepare(
      `UPDATE member_expiry_sms_sends
       SET status = 'pending',
           claimed_at = datetime('now'),
           error_code = NULL,
           error_message = NULL,
           updated_at = datetime('now')
       WHERE id = ? AND status IN ('failed', 'unknown')`,
    )
    .run(id)
  return result.changes === 1
}

export function listStalePendingSends(staleBeforeIso: string): MemberExpirySmsSend[] {
  const rows = getDb()
    .prepare(
      `${SEND_SELECT}
       WHERE status = 'pending'
         AND claimed_at IS NOT NULL
         AND claimed_at <= ?`,
    )
    .all(staleBeforeIso) as Array<
    Omit<MemberExpirySmsSend, "dry_run"> & { dry_run: number }
  >
  return rows.map((row) => ({ ...row, dry_run: row.dry_run === 1 }))
}

export function insertMemberExpirySmsLog(input: {
  sendId?: number | null
  memberId?: number | null
  expiryDate?: string | null
  ruleId?: number | null
  status: SendStatus | "test"
  phone?: string | null
  memberName?: string | null
  planName?: string | null
  ruleName?: string | null
  messageBody?: string | null
  messageType?: string | null
  exclusionReason?: ExclusionReason | string | null
  errorCode?: string | null
  errorMessage?: string | null
  providerMessageId?: string | null
  dryRun?: boolean
}): void {
  getDb()
    .prepare(
      `INSERT INTO member_expiry_sms_logs (
         send_id, member_id, expiry_date, rule_id, status, phone, member_name,
         plan_name, rule_name, message_body, message_type, exclusion_reason,
         error_code, error_message, provider_message_id, dry_run
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.sendId ?? null,
      input.memberId ?? null,
      input.expiryDate ?? null,
      input.ruleId ?? null,
      input.status,
      input.phone ?? null,
      input.memberName ?? null,
      input.planName ?? null,
      input.ruleName ?? null,
      input.messageBody ?? null,
      input.messageType ?? null,
      input.exclusionReason ?? null,
      input.errorCode ?? null,
      input.errorMessage ?? null,
      input.providerMessageId ?? null,
      input.dryRun === false ? 0 : 1,
    )
}

export function hasExpirySmsExclusionLog(input: {
  memberId: number
  ruleId: number
  expiryDate: string | null
  reason: string
}): boolean {
  const row = getDb()
    .prepare(
      `SELECT id FROM member_expiry_sms_logs
       WHERE member_id = ? AND rule_id = ? AND status = 'excluded'
         AND exclusion_reason = ?
         AND IFNULL(expiry_date, '') = IFNULL(?, '')
       LIMIT 1`,
    )
    .get(input.memberId, input.ruleId, input.reason, input.expiryDate) as
    | { id: number }
    | undefined
  return Boolean(row)
}

export function listMemberExpirySmsLogs(options?: {
  status?: string
  limit?: number
}): MemberExpirySmsLog[] {
  const limit = Math.min(500, Math.max(1, options?.limit ?? 200))
  if (options?.status && options.status !== "all") {
    return (
      getDb()
        .prepare(
          `SELECT id, send_id, member_id, expiry_date, rule_id, status, phone,
                  member_name, plan_name, rule_name, message_body, message_type,
                  exclusion_reason, error_code, error_message, provider_message_id,
                  dry_run, created_at
           FROM member_expiry_sms_logs
           WHERE status = ?
           ORDER BY id DESC
           LIMIT ?`,
        )
        .all(options.status, limit) as Array<
        Omit<MemberExpirySmsLog, "dry_run"> & { dry_run: number }
      >
    ).map((row) => ({ ...row, dry_run: row.dry_run === 1 }))
  }

  return (
    getDb()
      .prepare(
        `SELECT id, send_id, member_id, expiry_date, rule_id, status, phone,
                member_name, plan_name, rule_name, message_body, message_type,
                exclusion_reason, error_code, error_message, provider_message_id,
                dry_run, created_at
         FROM member_expiry_sms_logs
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(limit) as Array<Omit<MemberExpirySmsLog, "dry_run"> & { dry_run: number }>
  ).map((row) => ({ ...row, dry_run: row.dry_run === 1 }))
}

export function getLatestSuccessfulSendAt(memberId: number): string | null {
  const row = getDb()
    .prepare(
      `SELECT sent_at FROM member_expiry_sms_sends
       WHERE member_id = ? AND status = 'sent'
       ORDER BY sent_at DESC, id DESC
       LIMIT 1`,
    )
    .get(memberId) as { sent_at: string | null } | undefined
  return row?.sent_at ?? null
}

export function listMemberExpirySmsSendsByMember(
  memberId: number,
): MemberExpirySmsSend[] {
  const rows = getDb()
    .prepare(`${SEND_SELECT} WHERE member_id = ? ORDER BY id DESC`)
    .all(memberId) as Array<
    Omit<MemberExpirySmsSend, "dry_run"> & { dry_run: number }
  >
  return rows.map((row) => ({ ...row, dry_run: row.dry_run === 1 }))
}
