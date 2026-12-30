import type Database from "better-sqlite3"
import {
  DEFAULT_CATCH_UP_GRACE_MINUTES,
  DEFAULT_MESSAGE_TEMPLATE,
  DEFAULT_OFFSET_DAYS,
  DEFAULT_OFFSET_KIND,
  DEFAULT_RULE_NAME,
  DEFAULT_SEND_HOUR,
  DEFAULT_SEND_MINUTE,
  DEFAULT_SEND_WINDOW_END_HOUR,
  DEFAULT_SEND_WINDOW_END_MINUTE,
  DEFAULT_SEND_WINDOW_START_HOUR,
  DEFAULT_SEND_WINDOW_START_MINUTE,
  DEFAULT_STORE_NAME,
} from "@/lib/member-expiry-sms/constants"

function columnNames(
  database: Database.Database,
  tableName: string,
): Set<string> {
  const columns = database
    .prepare(`PRAGMA table_info(${tableName})`)
    .all() as { name: string }[]
  return new Set(columns.map((column) => column.name))
}

function addMemberOptOutColumn(database: Database.Database): void {
  const names = columnNames(database, "store_members")
  if (!names.has("expiry_sms_opt_out")) {
    database.exec(
      "ALTER TABLE store_members ADD COLUMN expiry_sms_opt_out INTEGER NOT NULL DEFAULT 0",
    )
  }
}

function createExpirySmsTables(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS member_expiry_sms_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0,
      bank_name TEXT NOT NULL DEFAULT '',
      account_number TEXT NOT NULL DEFAULT '',
      account_holder TEXT NOT NULL DEFAULT '',
      store_name TEXT NOT NULL DEFAULT '',
      store_phone TEXT NOT NULL DEFAULT '',
      catch_up_grace_minutes INTEGER NOT NULL DEFAULT 0,
      send_window_start_hour INTEGER NOT NULL DEFAULT 9,
      send_window_start_minute INTEGER NOT NULL DEFAULT 0,
      send_window_end_hour INTEGER NOT NULL DEFAULT 20,
      send_window_end_minute INTEGER NOT NULL DEFAULT 0,
      sms_unit_price INTEGER,
      lms_unit_price INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS member_expiry_sms_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      offset_kind TEXT NOT NULL CHECK (offset_kind IN ('before', 'on', 'after')),
      offset_days INTEGER NOT NULL DEFAULT 0,
      send_hour INTEGER NOT NULL,
      send_minute INTEGER NOT NULL,
      target_all_plans INTEGER NOT NULL DEFAULT 1,
      message_template TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS member_expiry_sms_rule_plans (
      rule_id INTEGER NOT NULL,
      plan_type_id INTEGER NOT NULL,
      PRIMARY KEY (rule_id, plan_type_id),
      FOREIGN KEY (rule_id) REFERENCES member_expiry_sms_rules(id),
      FOREIGN KEY (plan_type_id) REFERENCES store_plan_types(id)
    );

    CREATE TABLE IF NOT EXISTS member_expiry_sms_plan_settings (
      plan_type_id INTEGER PRIMARY KEY,
      extension_amount INTEGER,
      message_template TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (plan_type_id) REFERENCES store_plan_types(id)
    );

    CREATE TABLE IF NOT EXISTS member_expiry_sms_sends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      expiry_date TEXT NOT NULL,
      rule_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (
        status IN ('pending', 'sent', 'failed', 'unknown', 'excluded')
      ),
      phone TEXT,
      member_name TEXT,
      plan_name TEXT,
      rule_name TEXT,
      message_body TEXT,
      message_type TEXT,
      exclusion_reason TEXT,
      error_code TEXT,
      error_message TEXT,
      provider_message_id TEXT,
      dry_run INTEGER NOT NULL DEFAULT 1,
      claimed_at TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (member_id, expiry_date, rule_id),
      FOREIGN KEY (member_id) REFERENCES store_members(id),
      FOREIGN KEY (rule_id) REFERENCES member_expiry_sms_rules(id)
    );

    CREATE TABLE IF NOT EXISTS member_expiry_sms_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      send_id INTEGER,
      member_id INTEGER,
      expiry_date TEXT,
      rule_id INTEGER,
      status TEXT NOT NULL CHECK (
        status IN ('pending', 'sent', 'failed', 'unknown', 'excluded', 'test')
      ),
      phone TEXT,
      member_name TEXT,
      plan_name TEXT,
      rule_name TEXT,
      message_body TEXT,
      message_type TEXT,
      exclusion_reason TEXT,
      error_code TEXT,
      error_message TEXT,
      provider_message_id TEXT,
      dry_run INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (send_id) REFERENCES member_expiry_sms_sends(id)
    );

    CREATE INDEX IF NOT EXISTS idx_member_expiry_sms_sends_status
      ON member_expiry_sms_sends(status, claimed_at);

    CREATE INDEX IF NOT EXISTS idx_member_expiry_sms_logs_created
      ON member_expiry_sms_logs(created_at DESC, id DESC);
  `)
}

function addQuietHoursColumns(database: Database.Database): void {
  const names = columnNames(database, "member_expiry_sms_settings")
  const columns: Array<[string, string]> = [
    ["send_window_start_hour", "INTEGER NOT NULL DEFAULT 9"],
    ["send_window_start_minute", "INTEGER NOT NULL DEFAULT 0"],
    ["send_window_end_hour", "INTEGER NOT NULL DEFAULT 20"],
    ["send_window_end_minute", "INTEGER NOT NULL DEFAULT 0"],
  ]
  for (const [name, definition] of columns) {
    if (!names.has(name)) {
      database.exec(
        `ALTER TABLE member_expiry_sms_settings ADD COLUMN ${name} ${definition}`,
      )
    }
  }
}

function seedExpirySmsDefaults(database: Database.Database): void {
  database
    .prepare(
      `INSERT INTO member_expiry_sms_settings (
         id, enabled, store_name, catch_up_grace_minutes,
         send_window_start_hour, send_window_start_minute,
         send_window_end_hour, send_window_end_minute
       )
       SELECT 1, 0, ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (
         SELECT 1 FROM member_expiry_sms_settings WHERE id = 1
       )`,
    )
    .run(
      DEFAULT_STORE_NAME,
      DEFAULT_CATCH_UP_GRACE_MINUTES,
      DEFAULT_SEND_WINDOW_START_HOUR,
      DEFAULT_SEND_WINDOW_START_MINUTE,
      DEFAULT_SEND_WINDOW_END_HOUR,
      DEFAULT_SEND_WINDOW_END_MINUTE,
    )

  const ruleCount = database
    .prepare("SELECT COUNT(*) AS count FROM member_expiry_sms_rules")
    .get() as { count: number }

  if (ruleCount.count > 0) return

  database
    .prepare(
      `INSERT INTO member_expiry_sms_rules (
         name, enabled, offset_kind, offset_days, send_hour, send_minute,
         target_all_plans, message_template, sort_order
       ) VALUES (?, 1, ?, ?, ?, ?, 1, ?, 1)`,
    )
    .run(
      DEFAULT_RULE_NAME,
      DEFAULT_OFFSET_KIND,
      DEFAULT_OFFSET_DAYS,
      DEFAULT_SEND_HOUR,
      DEFAULT_SEND_MINUTE,
      DEFAULT_MESSAGE_TEMPLATE,
    )
}

/** 정액회원 만기 자동문자용 추가형 스키마. 기존 회원/문자 테이블은 유지한다. */
export function migrateMemberExpirySmsIfNeeded(
  database: Database.Database,
): void {
  addMemberOptOutColumn(database)
  createExpirySmsTables(database)
  addQuietHoursColumns(database)
  seedExpirySmsDefaults(database)
}
