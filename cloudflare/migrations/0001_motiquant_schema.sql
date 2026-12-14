-- MotiQuant tables in the shared MOTI D1 database.
-- All objects are namespaced with mq_; existing MOTI Tracking tables are untouched.
-- Safe to apply repeatedly. No existing tables are dropped or modified.

CREATE TABLE IF NOT EXISTS mq_trading_days (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trade_date TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  instrument TEXT NOT NULL,
  spot_price REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(trade_date, expiry_date, instrument)
);

CREATE TABLE IF NOT EXISTS mq_option_chain (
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
CREATE UNIQUE INDEX IF NOT EXISTS mq_idx_option_chain_unique
  ON mq_option_chain(trade_date, expiry_date, instrument, option_type, strike_price);
CREATE INDEX IF NOT EXISTS mq_idx_option_chain_slice
  ON mq_option_chain(trade_date, expiry_date, instrument);
CREATE INDEX IF NOT EXISTS mq_idx_option_chain_strike
  ON mq_option_chain(strike_price);

CREATE TABLE IF NOT EXISTS mq_upload_history (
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
CREATE INDEX IF NOT EXISTS mq_idx_upload_history_date
  ON mq_upload_history(trade_date, expiry_date);

CREATE TABLE IF NOT EXISTS mq_expiry_master (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  instrument TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  is_weekly INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(instrument, expiry_date)
);

CREATE TABLE IF NOT EXISTS mq_market_summary (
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
CREATE INDEX IF NOT EXISTS mq_idx_market_summary_expiry
  ON mq_market_summary(expiry_date, instrument, trade_date);

CREATE TABLE IF NOT EXISTS mq_app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
