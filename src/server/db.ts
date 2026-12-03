import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type DB = DatabaseSync;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  telegram_id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  last_name TEXT,
  language TEXT NOT NULL DEFAULT 'ru',
  role TEXT,
  display_name TEXT,
  phone TEXT,
  contact_telegram TEXT,
  show_contacts INTEGER NOT NULL DEFAULT 0,
  city_id TEXT,
  bio TEXT,
  experience_years INTEGER,
  categories TEXT NOT NULL DEFAULT '[]',
  notifications_enabled INTEGER NOT NULL DEFAULT 1,
  news_opt_in INTEGER NOT NULL DEFAULT 1,
  started_bot INTEGER NOT NULL DEFAULT 0,
  bot_blocked INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  vip_until INTEGER,
  discount_type TEXT,
  discount_value INTEGER,
  discount_promo_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  author_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  budget_mdl INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  schedule_type TEXT NOT NULL,
  schedule_start INTEGER,
  schedule_end INTEGER,
  status TEXT NOT NULL,
  chosen_response_id INTEGER,
  chosen_master_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  task_id INTEGER,
  claim_id INTEGER,
  path TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS responses (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL,
  master_id INTEGER NOT NULL,
  price_mdl INTEGER NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(task_id, master_id)
);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL,
  master_id INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL,
  master_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS promo_codes (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  value INTEGER NOT NULL,
  valid_from INTEGER,
  valid_until INTEGER,
  max_uses INTEGER,
  max_uses_per_user INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  batch_id TEXT,
  note TEXT,
  created_by INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS promo_redemptions (
  id INTEGER PRIMARY KEY,
  promo_id INTEGER NOT NULL,
  telegram_id INTEGER NOT NULL,
  redeemed_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS vip_claims (
  id INTEGER PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  amount_mdl INTEGER NOT NULL,
  plan_days INTEGER NOT NULL,
  discount_type TEXT,
  discount_value INTEGER,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by INTEGER
);
CREATE TABLE IF NOT EXISTS broadcasts (
  id INTEGER PRIMARY KEY,
  admin_id INTEGER NOT NULL,
  audience TEXT NOT NULL,
  text TEXT NOT NULL,
  photo_path TEXT,
  status TEXT NOT NULL,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE TABLE IF NOT EXISTS bot_messages (
  id INTEGER PRIMARY KEY,
  chat_id INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  task_id INTEGER,
  thread_master_id INTEGER,
  claim_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, created_at);
CREATE INDEX IF NOT EXISTS idx_responses_task ON responses(task_id);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(task_id, master_id);
CREATE INDEX IF NOT EXISTS idx_promo_batch ON promo_codes(batch_id);
CREATE INDEX IF NOT EXISTS idx_redeem_promo ON promo_redemptions(promo_id, telegram_id);
`;

export function openDatabase(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON");
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec(SCHEMA);
  return db;
}

export function all<T>(db: DB, sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...(params as never[])) as T[];
}

export function get<T>(db: DB, sql: string, ...params: unknown[]): T | undefined {
  return db.prepare(sql).get(...(params as never[])) as T | undefined;
}

export function run(db: DB, sql: string, ...params: unknown[]): { lastId: number; changes: number } {
  const result = db.prepare(sql).run(...(params as never[]));
  return { lastId: Number(result.lastInsertRowid), changes: Number(result.changes) };
}

export function tx(db: DB, fn: () => void): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    fn();
    db.exec("COMMIT");
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* already closed */
    }
    throw error;
  }
}
