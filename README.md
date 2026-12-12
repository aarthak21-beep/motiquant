# MotiQuant Pro — NIFTY 50 EOD Options Analytics

MotiQuant Pro is a local-first, institutional-grade NIFTY 50 End-of-Day (EOD) Options Chain analytics web application backed by SQLite.

## Features

- **Manual NSE & Custom CSV Upload**: Drag-and-drop CSV upload with automatic header row detection (handles title rows above headers), duplicate column handling (`OI`, `OI.1`, `VOLUME`, `VOLUME.1`, `IV`, `IV.1`, `LTP`, `LTP.1`), configurable column mapping, preview before import, and duplicate conflict resolution (`Skip`, `Replace`, `Cancel`).
- **Local SQLite Storage (`data/motiquant.db`)**: Stores `trading_days`, `option_chain`, `upload_history`, `expiry_master`, `market_summary`, and `app_settings` locally with unique composite constraints and indexes.
- **Options Analysis Engine**:
  - Total Call/Put OI, OI Change, and Volume
  - Open Interest PCR and Volume PCR
  - Max Pain payoff curve & strike calculation with transparent formula & assumptions
  - Support & Resistance levels, 3-strike OI concentration zones, and significant OI additions/unwindings
  - Buildup classification (`Long Buildup`, `Short Buildup`, `Short Covering`, `Long Unwinding`, or `Insufficient Data`)
- **10 Dedicated Pages**: Dashboard, CSV Upload, Option Chain (split CALLS | STRIKE | PUTS with ATM & ITM highlights, search, sort, range filters, and pagination), OI Analysis, PCR Analysis, Max Pain, Support & Resistance, Historical Analysis (expiry-isolated date-to-date comparison), Upload History, and Settings.
- **Export & Backup**: Export normalized CSV, Excel-compatible `.xls` workbook, and analysis summary CSV; download original uploaded CSVs; download & restore `.db` SQLite or `.json` backups (for manual Google Drive backup).

## Database Schema (SQLite)

Located at `data/motiquant.db` (auto-initialized on server startup in `server/db.ts`):

1. `trading_days` — `(id, trade_date, expiry_date, instrument, spot_price, created_at, updated_at)`
2. `option_chain` — `(id, trade_date, expiry_date, instrument, option_type, strike_price, oi, change_in_oi, volume, iv, ltp, price_change, bid_qty, bid_price, ask_price, ask_qty, created_at)` with unique index on `(trade_date, expiry_date, instrument, option_type, strike_price)`
3. `upload_history` — `(id, filename, original_file_path, trade_date, expiry_date, instrument, spot_price, row_count, inserted_count, replaced_count, skipped_count, duplicate_policy, status, error_message, uploaded_at)`
4. `expiry_master` — `(id, instrument, expiry_date, is_weekly, notes, created_at)`
5. `market_summary` — `(id, trade_date, expiry_date, instrument, spot_price, total_ce_oi, total_pe_oi, total_ce_oi_change, total_pe_oi_change, total_ce_volume, total_pe_volume, pcr_oi, pcr_volume, max_pain, highest_ce_oi_strike, highest_ce_oi, highest_pe_oi_strike, highest_pe_oi, highest_ce_oi_add_strike, highest_ce_oi_add, highest_pe_oi_add_strike, highest_pe_oi_add, calculated_at)`
6. `app_settings` — `(key, value, updated_at)`

## Installation & Running

Requires Node.js 22+ (uses built-in `node:sqlite`).

```bash
npm install
npm run dev
```

For production build:

```bash
npm run build
NODE_ENV=production npm start
```

Open `http://localhost:3000`.

## Sample CSVs

Two realistic NSE-format sample CSVs (including title rows, `CALLS`/`STRIKE`/`PUTS` layout, and duplicate column headers) are available in `public/samples/` and can be loaded directly from the **CSV Upload** page.

## Disclaimer

MotiQuant is an analytical tool for educational and personal research purposes. It does not provide guaranteed trading signals or financial advice.
