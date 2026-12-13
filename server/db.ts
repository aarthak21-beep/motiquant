import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings } from '../src/types.ts';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
export const DB_PATH = path.join(DATA_DIR, 'motiquant.db');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

export const DEFAULT_SETTINGS: AppSettings = {
  default_instrument: 'NIFTY 50',
  default_duplicate_policy: 'skip',
  table_page_size: 25,
  atm_range_default: 15,
};

let dbInstance: DatabaseSync | null = null;

export function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

export function getDateFolder(baseDir: string, dateStr?: string): string {
  const safeDate =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? dateStr
      : new Date().toISOString().slice(0, 10);
  const folder = path.join(baseDir, safeDate);
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS trading_days (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trade_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      instrument TEXT NOT NULL,
      spot_price REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(trade_date, expiry_date, instrument)
    );

    CREATE TABLE IF NOT EXISTS option_chain (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trade_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      instrument TEXT NOT NULL,
      option_type TEXT NOT NULL CHECK(option_type IN ('CE', 'PE')),
      strike_price REAL NOT NULL,
      oi REAL,
      change_in_oi REAL,
      volume REAL,
      iv REAL,
      ltp REAL,
      price_change REAL,
      bid_qty REAL,
      bid_price REAL,
      ask_price REAL,
      ask_qty REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_option_chain_unique
      ON option_chain(trade_date, expiry_date, instrument, option_type, strike_price);

    CREATE INDEX IF NOT EXISTS idx_option_chain_slice
      ON option_chain(trade_date, expiry_date, instrument);

    CREATE INDEX IF NOT EXISTS idx_option_chain_strike
      ON option_chain(strike_price);

    CREATE TABLE IF NOT EXISTS upload_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      original_file_path TEXT,
      trade_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      instrument TEXT NOT NULL,
      spot_price REAL,
      row_count INTEGER NOT NULL DEFAULT 0,
      inserted_count INTEGER NOT NULL DEFAULT 0,
      replaced_count INTEGER NOT NULL DEFAULT 0,
      skipped_count INTEGER NOT NULL DEFAULT 0,
      duplicate_policy TEXT NOT NULL DEFAULT 'skip',
      status TEXT NOT NULL DEFAULT 'success',
      error_message TEXT,
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_upload_history_date
      ON upload_history(trade_date, expiry_date);

    CREATE TABLE IF NOT EXISTS expiry_master (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      instrument TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      is_weekly INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(instrument, expiry_date)
    );

    CREATE TABLE IF NOT EXISTS market_summary (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trade_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      instrument TEXT NOT NULL,
      spot_price REAL,
      total_ce_oi REAL,
      total_pe_oi REAL,
      total_ce_oi_change REAL,
      total_pe_oi_change REAL,
      total_ce_volume REAL,
      total_pe_volume REAL,
      pcr_oi REAL,
      pcr_volume REAL,
      max_pain REAL,
      highest_ce_oi_strike REAL,
      highest_ce_oi REAL,
      highest_pe_oi_strike REAL,
      highest_pe_oi REAL,
      highest_ce_oi_add_strike REAL,
      highest_ce_oi_add REAL,
      highest_pe_oi_add_strike REAL,
      highest_pe_oi_add REAL,
      calculated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(trade_date, expiry_date, instrument)
    );

    CREATE INDEX IF NOT EXISTS idx_market_summary_expiry
      ON market_summary(expiry_date, instrument, trade_date);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const insertSetting = db.prepare(
    `INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)`
  );
  insertSetting.run('default_instrument', DEFAULT_SETTINGS.default_instrument);
  insertSetting.run('default_duplicate_policy', DEFAULT_SETTINGS.default_duplicate_policy);
  insertSetting.run('table_page_size', String(DEFAULT_SETTINGS.table_page_size));
  insertSetting.run('atm_range_default', String(DEFAULT_SETTINGS.atm_range_default));
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    ensureDirectories();
    dbInstance = new DatabaseSync(DB_PATH);
    initializeSchema(dbInstance);
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }
}

export function getSettings(db: DatabaseSync): AppSettings {
  const rows = db.prepare(`SELECT key, value FROM app_settings`).all() as Array<{
    key: string;
    value: string;
  }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const dup = map.get('default_duplicate_policy');
  return {
    default_instrument: map.get('default_instrument') || DEFAULT_SETTINGS.default_instrument,
    default_duplicate_policy:
      dup === 'replace' || dup === 'skip' || dup === 'cancel'
        ? dup
        : DEFAULT_SETTINGS.default_duplicate_policy,
    table_page_size: Number(map.get('table_page_size')) || DEFAULT_SETTINGS.table_page_size,
    atm_range_default: Number(map.get('atm_range_default')) || DEFAULT_SETTINGS.atm_range_default,
  };
}
