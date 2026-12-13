import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  BACKUPS_DIR,
  DB_PATH,
  UPLOADS_DIR,
  closeDb,
  ensureDirectories,
  getDateFolder,
  getDb,
  getSettings,
  initializeSchema,
} from './server/db.ts';
import {
  buildPairedStrikes,
  compareTwoDates,
  computeFullAnalytics,
  computeHistoricalTrend,
  recalculateMarketSummary,
} from './server/analysis.ts';
import {
  buildExcelWorkbookXml,
  buildNormalizedCsv,
  buildSummaryCsv,
  type FlatNormalizedRow,
} from './server/exportHelpers.ts';
import type {
  AppContextResponse,
  DuplicatePolicy,
  ExpiryMeta,
  OptionRecordInput,
  TradingDayMeta,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

ensureDirectories();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

function sanitizeFilename(name: string): string {
  return path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
}

function isValidIsoDate(val: unknown): val is string {
  if (typeof val !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(val)) return false;
  const [year, month, day] = val.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function createServerApp() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      db.prepare('SELECT 1').get();
      res.json({ ok: true, database: 'sqlite' });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'DB error' });
    }
  });

  app.get('/api/context', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const tradingDays = db
        .prepare(
          `SELECT trade_date, expiry_date, instrument, spot_price
           FROM trading_days
           ORDER BY instrument ASC, expiry_date ASC, trade_date DESC`
        )
        .all() as unknown as TradingDayMeta[];

      const expiriesRaw = db
        .prepare(
          `SELECT instrument, expiry_date
           FROM expiry_master
           ORDER BY instrument ASC, expiry_date ASC`
        )
        .all() as Array<{ instrument: string; expiry_date: string }>;

      const settings = getSettings(db);
      const instrumentSet = new Set<string>([settings.default_instrument]);
      const expiriesByInstrument: Record<string, ExpiryMeta[]> = {};

      for (const exp of expiriesRaw) {
        instrumentSet.add(exp.instrument);
      }
      for (const td of tradingDays) {
        instrumentSet.add(td.instrument);
      }

      for (const inst of instrumentSet) {
        const expDates = new Set<string>();
        for (const exp of expiriesRaw) {
          if (exp.instrument === inst) expDates.add(exp.expiry_date);
        }
        for (const td of tradingDays) {
          if (td.instrument === inst) expDates.add(td.expiry_date);
        }
        expiriesByInstrument[inst] = Array.from(expDates)
          .sort((a, b) => a.localeCompare(b))
          .map((expiry_date) => ({
            instrument: inst,
            expiry_date,
            trade_dates: tradingDays
              .filter((t) => t.instrument === inst && t.expiry_date === expiry_date)
              .map((t) => t.trade_date)
              .sort((a, b) => b.localeCompare(a)),
          }));
      }

      const counts = db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM option_chain) AS total_records,
             (SELECT COUNT(*) FROM trading_days) AS total_days,
             (SELECT COUNT(*) FROM expiry_master) AS total_expiries,
             (SELECT COUNT(*) FROM upload_history) AS total_uploads`
        )
        .get() as {
          total_records: number;
          total_days: number;
          total_expiries: number;
          total_uploads: number;
        };

      const payload: AppContextResponse = {
        instruments: Array.from(instrumentSet).sort(),
        expiries_by_instrument: expiriesByInstrument,
        trading_days: tradingDays,
        settings,
        db_stats: counts,
      };
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load context' });
    }
  });

  app.get('/api/analytics', (req: Request, res: Response) => {
    try {
      const tradeDate = String(req.query.tradeDate || '');
      const expiryDate = String(req.query.expiryDate || '');
      const instrument = String(req.query.instrument || 'NIFTY 50');

      if (!isValidIsoDate(tradeDate) || !isValidIsoDate(expiryDate)) {
        res.status(400).json({ error: 'Valid tradeDate and expiryDate (YYYY-MM-DD) are required.' });
        return;
      }

      const db = getDb();
      const analytics = computeFullAnalytics(db, tradeDate, expiryDate, instrument);
      res.json(analytics);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Analytics error' });
    }
  });

  app.get('/api/option-chain', (req: Request, res: Response) => {
    try {
      const tradeDate = String(req.query.tradeDate || '');
      const expiryDate = String(req.query.expiryDate || '');
      const instrument = String(req.query.instrument || 'NIFTY 50');
      const search = String(req.query.search || '').trim();
      const minStrike = toNullableNumber(req.query.minStrike);
      const maxStrike = toNullableNumber(req.query.maxStrike);
      const sortBy = String(req.query.sortBy || 'strike_price');
      const sortDir = String(req.query.sortDir || 'asc').toLowerCase() === 'desc' ? -1 : 1;
      const page = Math.max(1, Number(req.query.page || 1));
      const pageSize = Math.min(200, Math.max(5, Number(req.query.pageSize || 25)));

      if (!isValidIsoDate(tradeDate) || !isValidIsoDate(expiryDate)) {
        res.status(400).json({ error: 'Valid tradeDate and expiryDate are required.' });
        return;
      }

      const db = getDb();
      const analytics = computeFullAnalytics(db, tradeDate, expiryDate, instrument);
      let rows = analytics.strikes;

      if (search) {
        rows = rows.filter((r) => String(r.strike_price).includes(search));
      }
      if (minStrike !== null) {
        rows = rows.filter((r) => r.strike_price >= minStrike);
      }
      if (maxStrike !== null) {
        rows = rows.filter((r) => r.strike_price <= maxStrike);
      }

      const getSortValue = (r: (typeof rows)[number]): number => {
        switch (sortBy) {
          case 'ce_oi':
            return r.ce?.oi ?? -Infinity;
          case 'ce_change_in_oi':
            return r.ce?.change_in_oi ?? -Infinity;
          case 'ce_volume':
            return r.ce?.volume ?? -Infinity;
          case 'ce_iv':
            return r.ce?.iv ?? -Infinity;
          case 'ce_ltp':
            return r.ce?.ltp ?? -Infinity;
          case 'pe_oi':
            return r.pe?.oi ?? -Infinity;
          case 'pe_change_in_oi':
            return r.pe?.change_in_oi ?? -Infinity;
          case 'pe_volume':
            return r.pe?.volume ?? -Infinity;
          case 'pe_iv':
            return r.pe?.iv ?? -Infinity;
          case 'pe_ltp':
            return r.pe?.ltp ?? -Infinity;
          case 'total_oi':
            return r.total_oi;
          case 'strike_price':
          default:
            return r.strike_price;
        }
      };

      rows = [...rows].sort((a, b) => {
        const va = getSortValue(a);
        const vb = getSortValue(b);
        if (va === vb) return a.strike_price - b.strike_price;
        return (va - vb) * sortDir;
      });

      const totalRows = rows.length;
      const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
      const safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * pageSize;
      const paged = rows.slice(offset, offset + pageSize);

      res.json({
        summary: analytics.summary,
        rows: paged,
        pagination: {
          page: safePage,
          pageSize,
          totalRows,
          totalPages,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Option chain error' });
    }
  });

  app.get('/api/historical/trend', (req: Request, res: Response) => {
    try {
      const expiryDate = String(req.query.expiryDate || '');
      const instrument = String(req.query.instrument || 'NIFTY 50');

      if (!isValidIsoDate(expiryDate)) {
        res.status(400).json({ error: 'Valid expiryDate (YYYY-MM-DD) is required.' });
        return;
      }

      const db = getDb();
      const trend = computeHistoricalTrend(db, expiryDate, instrument);
      res.json({ expiry_date: expiryDate, instrument, points: trend });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Historical trend error' });
    }
  });

  app.get('/api/historical/compare', (req: Request, res: Response) => {
    try {
      const dateA = String(req.query.dateA || '');
      const dateB = String(req.query.dateB || '');
      const expiryDate = String(req.query.expiryDate || '');
      const instrument = String(req.query.instrument || 'NIFTY 50');

      if (!isValidIsoDate(dateA) || !isValidIsoDate(dateB) || !isValidIsoDate(expiryDate)) {
        res.status(400).json({ error: 'Valid dateA, dateB, and expiryDate are required.' });
        return;
      }

      const db = getDb();
      const comparison = compareTwoDates(db, dateA, dateB, expiryDate, instrument);
      res.json(comparison);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Comparison error' });
    }
  });

  app.post('/api/uploads/check-duplicates', (req: Request, res: Response) => {
    try {
      const { tradeDate, expiryDate, instrument, keys } = req.body as {
        tradeDate: string;
        expiryDate: string;
        instrument: string;
        keys: Array<{ option_type: 'CE' | 'PE'; strike_price: number }>;
      };

      if (!isValidIsoDate(tradeDate) || !isValidIsoDate(expiryDate) || !instrument) {
        res.status(400).json({ error: 'Invalid tradeDate, expiryDate, or instrument.' });
        return;
      }

      const db = getDb();
      const existingRows = db
        .prepare(
          `SELECT option_type, strike_price FROM option_chain
           WHERE trade_date = ? AND expiry_date = ? AND instrument = ?`
        )
        .all(tradeDate, expiryDate, instrument) as Array<{
          option_type: string;
          strike_price: number;
        }>;

      const existingSet = new Set(existingRows.map((r) => `${r.option_type}:${r.strike_price}`));
      let duplicateCount = 0;
      const incoming = Array.isArray(keys) ? keys : [];
      for (const k of incoming) {
        if (existingSet.has(`${k.option_type}:${k.strike_price}`)) {
          duplicateCount++;
        }
      }

      res.json({
        existing_slice_records: existingRows.length,
        duplicate_count: duplicateCount,
        incoming_count: incoming.length,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Duplicate check failed' });
    }
  });

  app.post(
    '/api/uploads/import',
    uploadMiddleware.single('file'),
    (req: Request, res: Response) => {
      const db = getDb();
      try {
        let payloadRaw: unknown = req.body?.payload;
        if (typeof payloadRaw === 'string') {
          payloadRaw = JSON.parse(payloadRaw);
        } else if (!payloadRaw && req.body && req.body.records) {
          payloadRaw = req.body;
        }

        const body = payloadRaw as {
          tradeDate: string;
          expiryDate: string;
          instrument: string;
          spotPrice: number | null;
          duplicatePolicy: DuplicatePolicy;
          filename: string;
          rawCsvText?: string;
          records: OptionRecordInput[];
        };

        if (!body || !isValidIsoDate(body.tradeDate) || !isValidIsoDate(body.expiryDate)) {
          res.status(400).json({ error: 'Valid calendar dates for tradeDate and expiryDate (YYYY-MM-DD) are required.' });
          return;
        }
        if (body.expiryDate < body.tradeDate) {
          res.status(400).json({ error: 'Expiry Date cannot be earlier than Trade Date.' });
          return;
        }

        const instrument = String(body.instrument || 'NIFTY 50').trim();
        if (!instrument) {
          res.status(400).json({ error: 'Instrument name is required.' });
          return;
        }

        const policy: DuplicatePolicy =
          body.duplicatePolicy === 'replace' ||
          body.duplicatePolicy === 'skip' ||
          body.duplicatePolicy === 'cancel'
            ? body.duplicatePolicy
            : 'skip';

        if (policy === 'cancel') {
          res.json({ cancelled: true, message: 'Import cancelled by user.' });
          return;
        }

        const records = Array.isArray(body.records) ? body.records : [];
        if (records.length === 0) {
          res.status(400).json({ error: 'No valid option chain records to import.' });
          return;
        }

        // Preserve original CSV file inside date-wise folder
        const originalName = sanitizeFilename(
          req.file?.originalname || body.filename || 'uploaded.csv'
        );
        const uploadFolder = getDateFolder(UPLOADS_DIR, body.tradeDate);
        const savedFilename = `${Date.now()}_${originalName}`;
        const savedFilePath = path.join(uploadFolder, savedFilename);

        if (req.file?.buffer) {
          fs.writeFileSync(savedFilePath, req.file.buffer);
        } else if (typeof body.rawCsvText === 'string' && body.rawCsvText.length > 0) {
          fs.writeFileSync(savedFilePath, body.rawCsvText, 'utf-8');
        }

        const spotPrice = toNullableNumber(body.spotPrice);

        let insertedCount = 0;
        let replacedCount = 0;
        let skippedCount = 0;

        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare(
            `INSERT INTO expiry_master (instrument, expiry_date)
             VALUES (?, ?)
             ON CONFLICT(instrument, expiry_date) DO NOTHING`
          ).run(instrument, body.expiryDate);

          db.prepare(
            `INSERT INTO trading_days (trade_date, expiry_date, instrument, spot_price)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(trade_date, expiry_date, instrument) DO UPDATE SET
               spot_price = COALESCE(excluded.spot_price, trading_days.spot_price),
               updated_at = datetime('now')`
          ).run(body.tradeDate, body.expiryDate, instrument, spotPrice);

          const checkStmt = db.prepare(
            `SELECT id FROM option_chain
             WHERE trade_date = ? AND expiry_date = ? AND instrument = ? AND option_type = ? AND strike_price = ?`
          );

          const insertStmt = db.prepare(
            `INSERT INTO option_chain (
               trade_date, expiry_date, instrument, option_type, strike_price,
               oi, change_in_oi, volume, iv, ltp, price_change,
               bid_qty, bid_price, ask_price, ask_qty
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );

          const updateStmt = db.prepare(
            `UPDATE option_chain SET
               oi = ?, change_in_oi = ?, volume = ?, iv = ?, ltp = ?, price_change = ?,
               bid_qty = ?, bid_price = ?, ask_price = ?, ask_qty = ?
             WHERE trade_date = ? AND expiry_date = ? AND instrument = ? AND option_type = ? AND strike_price = ?`
          );

          for (const rec of records) {
            if (
              (rec.option_type !== 'CE' && rec.option_type !== 'PE') ||
              typeof rec.strike_price !== 'number' ||
              !Number.isFinite(rec.strike_price)
            ) {
              continue;
            }

            const existing = checkStmt.get(
              body.tradeDate,
              body.expiryDate,
              instrument,
              rec.option_type,
              rec.strike_price
            ) as { id: number } | undefined;

            if (existing) {
              if (policy === 'skip') {
                skippedCount++;
                continue;
              }
              updateStmt.run(
                toNullableNumber(rec.oi),
                toNullableNumber(rec.change_in_oi),
                toNullableNumber(rec.volume),
                toNullableNumber(rec.iv),
                toNullableNumber(rec.ltp),
                toNullableNumber(rec.price_change),
                toNullableNumber(rec.bid_qty),
                toNullableNumber(rec.bid_price),
                toNullableNumber(rec.ask_price),
                toNullableNumber(rec.ask_qty),
                body.tradeDate,
                body.expiryDate,
                instrument,
                rec.option_type,
                rec.strike_price
              );
              replacedCount++;
            } else {
              insertStmt.run(
                body.tradeDate,
                body.expiryDate,
                instrument,
                rec.option_type,
                rec.strike_price,
                toNullableNumber(rec.oi),
                toNullableNumber(rec.change_in_oi),
                toNullableNumber(rec.volume),
                toNullableNumber(rec.iv),
                toNullableNumber(rec.ltp),
                toNullableNumber(rec.price_change),
                toNullableNumber(rec.bid_qty),
                toNullableNumber(rec.bid_price),
                toNullableNumber(rec.ask_price),
                toNullableNumber(rec.ask_qty)
              );
              insertedCount++;
            }
          }

          const relPath = path.relative(process.cwd(), savedFilePath);
          db.prepare(
            `INSERT INTO upload_history (
               filename, original_file_path, trade_date, expiry_date, instrument,
               spot_price, row_count, inserted_count, replaced_count, skipped_count,
               duplicate_policy, status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'success')`
          ).run(
            originalName,
            fs.existsSync(savedFilePath) ? relPath : null,
            body.tradeDate,
            body.expiryDate,
            instrument,
            spotPrice,
            records.length,
            insertedCount,
            replacedCount,
            skippedCount,
            policy
          );

          const summary = recalculateMarketSummary(
            db,
            body.tradeDate,
            body.expiryDate,
            instrument
          );

          db.exec('COMMIT');

          res.json({
            success: true,
            inserted_count: insertedCount,
            replaced_count: replacedCount,
            skipped_count: skippedCount,
            total_processed: records.length,
            summary,
          });
        } catch (txErr) {
          db.exec('ROLLBACK');
          throw txErr;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Import failed';
        res.status(500).json({ error: message });
      }
    }
  );

  app.get('/api/uploads', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const rows = db
        .prepare(`SELECT * FROM upload_history ORDER BY uploaded_at DESC, id DESC`)
        .all();
      res.json({ uploads: rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load uploads' });
    }
  });

  app.get('/api/uploads/:id/download', (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const db = getDb();
      const row = db
        .prepare(`SELECT filename, original_file_path FROM upload_history WHERE id = ?`)
        .get(id) as { filename: string; original_file_path: string | null } | undefined;

      if (!row || !row.original_file_path) {
        res.status(404).json({ error: 'Original uploaded CSV file not found.' });
        return;
      }

      const absPath = path.resolve(process.cwd(), row.original_file_path);
      if (!absPath.startsWith(UPLOADS_DIR) || !fs.existsSync(absPath)) {
        res.status(404).json({ error: 'Saved CSV file is missing from disk.' });
        return;
      }

      res.download(absPath, row.filename);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Download failed' });
    }
  });

  app.delete('/api/uploads/:id', (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const deleteData = req.query.deleteData === 'true';
      const db = getDb();

      const row = db
        .prepare(`SELECT * FROM upload_history WHERE id = ?`)
        .get(id) as
        | {
            id: number;
            original_file_path: string | null;
            trade_date: string;
            expiry_date: string;
            instrument: string;
          }
        | undefined;

      if (!row) {
        res.status(404).json({ error: 'Upload record not found.' });
        return;
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(`DELETE FROM upload_history WHERE id = ?`).run(id);

        if (deleteData) {
          db.prepare(
            `DELETE FROM option_chain WHERE trade_date = ? AND expiry_date = ? AND instrument = ?`
          ).run(row.trade_date, row.expiry_date, row.instrument);
          db.prepare(
            `DELETE FROM market_summary WHERE trade_date = ? AND expiry_date = ? AND instrument = ?`
          ).run(row.trade_date, row.expiry_date, row.instrument);
          db.prepare(
            `DELETE FROM trading_days WHERE trade_date = ? AND expiry_date = ? AND instrument = ?`
          ).run(row.trade_date, row.expiry_date, row.instrument);
        }
        db.exec('COMMIT');
      } catch (txErr) {
        db.exec('ROLLBACK');
        throw txErr;
      }

      if (row.original_file_path) {
        const absPath = path.resolve(process.cwd(), row.original_file_path);
        if (absPath.startsWith(UPLOADS_DIR) && fs.existsSync(absPath)) {
          fs.unlinkSync(absPath);
        }
      }

      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  app.get('/api/export/option-chain', (req: Request, res: Response) => {
    try {
      const tradeDate = String(req.query.tradeDate || '');
      const expiryDate = String(req.query.expiryDate || '');
      const instrument = String(req.query.instrument || 'NIFTY 50');
      const format = String(req.query.format || 'csv');

      if (!isValidIsoDate(tradeDate) || !isValidIsoDate(expiryDate)) {
        res.status(400).json({ error: 'Valid tradeDate and expiryDate are required.' });
        return;
      }

      const db = getDb();
      const rawRows = db
        .prepare(
          `SELECT * FROM option_chain
           WHERE trade_date = ? AND expiry_date = ? AND instrument = ?
           ORDER BY strike_price ASC, option_type ASC`
        )
        .all(tradeDate, expiryDate, instrument) as unknown as FlatNormalizedRow[];

      const baseName = `motiquant_${instrument.replace(/\s+/g, '_')}_${tradeDate}_exp_${expiryDate}`;

      if (format === 'xls') {
        const analytics = computeFullAnalytics(db, tradeDate, expiryDate, instrument);
        const xml = buildExcelWorkbookXml(analytics, analytics.strikes);
        res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.xls"`);
        res.send(xml);
        return;
      }

      const includeBom = format === 'excel-csv';
      const csv = buildNormalizedCsv(rawRows, includeBom);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.csv"`);
      res.send(csv);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  app.get('/api/export/summary', (req: Request, res: Response) => {
    try {
      const tradeDate = String(req.query.tradeDate || '');
      const expiryDate = String(req.query.expiryDate || '');
      const instrument = String(req.query.instrument || 'NIFTY 50');
      const format = String(req.query.format || 'csv');

      if (!isValidIsoDate(tradeDate) || !isValidIsoDate(expiryDate)) {
        res.status(400).json({ error: 'Valid tradeDate and expiryDate are required.' });
        return;
      }

      const db = getDb();
      const analytics = computeFullAnalytics(db, tradeDate, expiryDate, instrument);
      const baseName = `motiquant_summary_${instrument.replace(/\s+/g, '_')}_${tradeDate}_exp_${expiryDate}`;

      if (format === 'xls') {
        const xml = buildExcelWorkbookXml(analytics, analytics.strikes);
        res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.xls"`);
        res.send(xml);
        return;
      }

      const csv = buildSummaryCsv(analytics, true);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.csv"`);
      res.send(csv);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Summary export failed' });
    }
  });

  app.get('/api/backup/sqlite', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const today = new Date().toISOString().slice(0, 10);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const folder = getDateFolder(BACKUPS_DIR, today);
      const backupFilename = `motiquant_backup_${timestamp}.db`;
      const backupPath = path.join(folder, backupFilename);

      const escapedPath = backupPath.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${escapedPath}'`);

      res.download(backupPath, backupFilename);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'SQLite backup failed' });
    }
  });

  app.get('/api/backup/json', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const today = new Date().toISOString().slice(0, 10);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const folder = getDateFolder(BACKUPS_DIR, today);
      const backupFilename = `motiquant_backup_${timestamp}.json`;
      const backupPath = path.join(folder, backupFilename);

      const snapshot = {
        app: 'MotiQuant Pro',
        version: 1,
        exported_at: new Date().toISOString(),
        tables: {
          trading_days: db.prepare('SELECT * FROM trading_days').all(),
          option_chain: db.prepare('SELECT * FROM option_chain').all(),
          upload_history: db.prepare('SELECT * FROM upload_history').all(),
          expiry_master: db.prepare('SELECT * FROM expiry_master').all(),
          market_summary: db.prepare('SELECT * FROM market_summary').all(),
          app_settings: db.prepare('SELECT * FROM app_settings').all(),
        },
      };

      const jsonStr = JSON.stringify(snapshot, null, 2);
      fs.writeFileSync(backupPath, jsonStr, 'utf-8');

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${backupFilename}"`);
      res.send(jsonStr);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'JSON backup failed' });
    }
  });

  app.post(
    '/api/backup/restore',
    uploadMiddleware.single('backup'),
    (req: Request, res: Response) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'No backup file uploaded.' });
          return;
        }

        const ext = path.extname(req.file.originalname).toLowerCase();

        if (ext === '.json') {
          const parsed = JSON.parse(req.file.buffer.toString('utf-8')) as {
            app?: string;
            tables?: Record<string, Array<Record<string, unknown>>>;
          };
          if (!parsed || !parsed.tables || !Array.isArray(parsed.tables.option_chain)) {
            res.status(400).json({ error: 'Invalid MotiQuant JSON backup structure.' });
            return;
          }

          const db = getDb();
          db.exec('BEGIN IMMEDIATE');
          try {
            db.exec(`
              DELETE FROM option_chain;
              DELETE FROM trading_days;
              DELETE FROM upload_history;
              DELETE FROM expiry_master;
              DELETE FROM market_summary;
            `);

            const tdRows = parsed.tables.trading_days || [];
            const tdStmt = db.prepare(
              `INSERT INTO trading_days (trade_date, expiry_date, instrument, spot_price, created_at, updated_at)
               VALUES (?, ?, ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))`
            );
            for (const r of tdRows) {
              tdStmt.run(
                String(r.trade_date),
                String(r.expiry_date),
                String(r.instrument),
                toNullableNumber(r.spot_price),
                r.created_at ? String(r.created_at) : null,
                r.updated_at ? String(r.updated_at) : null
              );
            }

            const expRows = parsed.tables.expiry_master || [];
            const expStmt = db.prepare(
              `INSERT INTO expiry_master (instrument, expiry_date, is_weekly, notes, created_at)
               VALUES (?, ?, ?, ?, COALESCE(?, datetime('now')))`
            );
            for (const r of expRows) {
              expStmt.run(
                String(r.instrument),
                String(r.expiry_date),
                Number(r.is_weekly ?? 1),
                r.notes ? String(r.notes) : null,
                r.created_at ? String(r.created_at) : null
              );
            }

            const ocRows = parsed.tables.option_chain || [];
            const ocStmt = db.prepare(
              `INSERT INTO option_chain (
                 trade_date, expiry_date, instrument, option_type, strike_price,
                 oi, change_in_oi, volume, iv, ltp, price_change,
                 bid_qty, bid_price, ask_price, ask_qty, created_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`
            );
            for (const r of ocRows) {
              ocStmt.run(
                String(r.trade_date),
                String(r.expiry_date),
                String(r.instrument),
                String(r.option_type),
                Number(r.strike_price),
                toNullableNumber(r.oi),
                toNullableNumber(r.change_in_oi),
                toNullableNumber(r.volume),
                toNullableNumber(r.iv),
                toNullableNumber(r.ltp),
                toNullableNumber(r.price_change),
                toNullableNumber(r.bid_qty),
                toNullableNumber(r.bid_price),
                toNullableNumber(r.ask_price),
                toNullableNumber(r.ask_qty),
                r.created_at ? String(r.created_at) : null
              );
            }

            const uhRows = parsed.tables.upload_history || [];
            const uhStmt = db.prepare(
              `INSERT INTO upload_history (
                 filename, original_file_path, trade_date, expiry_date, instrument,
                 spot_price, row_count, inserted_count, replaced_count, skipped_count,
                 duplicate_policy, status, error_message, uploaded_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`
            );
            for (const r of uhRows) {
              uhStmt.run(
                String(r.filename),
                r.original_file_path ? String(r.original_file_path) : null,
                String(r.trade_date),
                String(r.expiry_date),
                String(r.instrument),
                toNullableNumber(r.spot_price),
                Number(r.row_count ?? 0),
                Number(r.inserted_count ?? 0),
                Number(r.replaced_count ?? 0),
                Number(r.skipped_count ?? 0),
                String(r.duplicate_policy ?? 'skip'),
                String(r.status ?? 'success'),
                r.error_message ? String(r.error_message) : null,
                r.uploaded_at ? String(r.uploaded_at) : null
              );
            }

            const msRows = parsed.tables.market_summary || [];
            const msStmt = db.prepare(
              `INSERT INTO market_summary (
                 trade_date, expiry_date, instrument, spot_price,
                 total_ce_oi, total_pe_oi, total_ce_oi_change, total_pe_oi_change,
                 total_ce_volume, total_pe_volume, pcr_oi, pcr_volume, max_pain,
                 highest_ce_oi_strike, highest_ce_oi, highest_pe_oi_strike, highest_pe_oi,
                 highest_ce_oi_add_strike, highest_ce_oi_add, highest_pe_oi_add_strike, highest_pe_oi_add,
                 calculated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`
            );
            for (const r of msRows) {
              msStmt.run(
                String(r.trade_date),
                String(r.expiry_date),
                String(r.instrument),
                toNullableNumber(r.spot_price),
                toNullableNumber(r.total_ce_oi),
                toNullableNumber(r.total_pe_oi),
                toNullableNumber(r.total_ce_oi_change),
                toNullableNumber(r.total_pe_oi_change),
                toNullableNumber(r.total_ce_volume),
                toNullableNumber(r.total_pe_volume),
                toNullableNumber(r.pcr_oi),
                toNullableNumber(r.pcr_volume),
                toNullableNumber(r.max_pain),
                toNullableNumber(r.highest_ce_oi_strike),
                toNullableNumber(r.highest_ce_oi),
                toNullableNumber(r.highest_pe_oi_strike),
                toNullableNumber(r.highest_pe_oi),
                toNullableNumber(r.highest_ce_oi_add_strike),
                toNullableNumber(r.highest_ce_oi_add),
                toNullableNumber(r.highest_pe_oi_add_strike),
                toNullableNumber(r.highest_pe_oi_add),
                r.calculated_at ? String(r.calculated_at) : null
              );
            }

            db.exec('COMMIT');
            res.json({
              restored: true,
              format: 'json',
              records: ocRows.length,
              trading_days: tdRows.length,
            });
            return;
          } catch (txErr) {
            db.exec('ROLLBACK');
            throw txErr;
          }
        }

        if (ext === '.db' || ext === '.sqlite' || ext === '.sqlite3') {
          // Validate SQLite magic header "SQLite format 3\0"
          const header = req.file.buffer.subarray(0, 16).toString('utf-8');
          if (!header.startsWith('SQLite format 3')) {
            res.status(400).json({ error: 'Uploaded file is not a valid SQLite database.' });
            return;
          }

          const tempPath = path.join(BACKUPS_DIR, `validate_${Date.now()}.db`);
          fs.writeFileSync(tempPath, req.file.buffer);
          try {
            const testDb = new DatabaseSync(tempPath);
            const tables = testDb
              .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
              .all() as Array<{ name: string }>;
            const tableNames = new Set(tables.map((t) => t.name));
            const required = ['option_chain', 'trading_days', 'expiry_master', 'market_summary'];
            for (const reqTable of required) {
              if (!tableNames.has(reqTable)) {
                testDb.close();
                fs.unlinkSync(tempPath);
                res.status(400).json({
                  error: `Invalid MotiQuant backup: missing table "${reqTable}".`,
                });
                return;
              }
            }
            const countRow = testDb
              .prepare('SELECT COUNT(*) AS c FROM option_chain')
              .get() as { c: number };
            testDb.close();

            // Safety snapshot of current DB before replacing
            const currentDb = getDb();
            const preRestoreFolder = getDateFolder(BACKUPS_DIR);
            const preRestorePath = path.join(
              preRestoreFolder,
              `pre_restore_${Date.now()}.db`
            );
            currentDb.exec(`VACUUM INTO '${preRestorePath.replace(/'/g, "''")}'`);
            closeDb();

            fs.copyFileSync(tempPath, DB_PATH);
            fs.unlinkSync(tempPath);

            // Reopen and ensure schema upgrades/indexes exist
            const reopened = getDb();
            initializeSchema(reopened);

            res.json({
              restored: true,
              format: 'sqlite',
              records: countRow.c,
            });
            return;
          } catch (valErr) {
            if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
            throw valErr;
          }
        }

        res.status(400).json({
          error: 'Unsupported backup format. Upload a .db SQLite backup or .json MotiQuant backup.',
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Restore failed' });
      }
    }
  );

  app.get('/api/settings', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      res.json(getSettings(db));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Settings error' });
    }
  });

  app.put('/api/settings', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const body = req.body as Partial<{
        default_instrument: string;
        default_duplicate_policy: DuplicatePolicy;
        table_page_size: number;
        atm_range_default: number;
      }>;

      const upsert = db.prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      );

      if (typeof body.default_instrument === 'string' && body.default_instrument.trim()) {
        upsert.run('default_instrument', body.default_instrument.trim());
      }
      if (
        body.default_duplicate_policy === 'skip' ||
        body.default_duplicate_policy === 'replace' ||
        body.default_duplicate_policy === 'cancel'
      ) {
        upsert.run('default_duplicate_policy', body.default_duplicate_policy);
      }
      if (typeof body.table_page_size === 'number' && body.table_page_size >= 10) {
        upsert.run('table_page_size', String(Math.min(200, Math.round(body.table_page_size))));
      }
      if (typeof body.atm_range_default === 'number' && body.atm_range_default >= 5) {
        upsert.run('atm_range_default', String(Math.min(50, Math.round(body.atm_range_default))));
      }

      res.json(getSettings(db));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save settings' });
    }
  });

  app.post('/api/database/reset', (req: Request, res: Response) => {
    try {
      if (req.body?.confirm !== 'RESET_ALL_DATA') {
        res.status(400).json({ error: 'Confirmation phrase mismatch.' });
        return;
      }
      const db = getDb();
      db.exec(`
        DELETE FROM option_chain;
        DELETE FROM trading_days;
        DELETE FROM upload_history;
        DELETE FROM expiry_master;
        DELETE FROM market_summary;
      `);
      res.json({ reset: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Database reset failed' });
    }
  });

  return app;
}

async function start() {
  const app = createServerApp();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MotiQuant Pro server running on http://0.0.0.0:${PORT}`);
  });
}

start();
