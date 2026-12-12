import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import type { AppSettings, DuplicatePolicy } from '../types';
import {
  resetAllDatabaseData,
  restoreBackupFile,
  updateAppSettings,
} from '../api/client';
import { Panel } from '../components/SharedUi';

interface SettingsPageProps {
  settings: AppSettings;
  selectedInstrument: string;
  selectedExpiry: string;
  selectedTradeDate: string;
  onRefreshContext: () => Promise<void>;
}

export function SettingsPage({
  settings,
  selectedInstrument,
  selectedExpiry,
  selectedTradeDate,
  onRefreshContext,
}: SettingsPageProps) {
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const [defaultInstrument, setDefaultInstrument] = useState(settings.default_instrument);
  const [defaultDuplicatePolicy, setDefaultDuplicatePolicy] = useState<DuplicatePolicy>(
    settings.default_duplicate_policy
  );
  const [tablePageSize, setTablePageSize] = useState(settings.table_page_size);
  const [atmRangeDefault, setAtmRangeDefault] = useState(settings.atm_range_default);

  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    try {
      await updateAppSettings({
        default_instrument: defaultInstrument.trim() || 'NIFTY 50',
        default_duplicate_policy: defaultDuplicatePolicy,
        table_page_size: Number(tablePageSize) || 25,
        atm_range_default: Number(atmRangeDefault) || 15,
      });
      await onRefreshContext();
      setStatusMessage({ type: 'success', text: 'Preferences saved to SQLite app_settings.' });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreUpload = async (file: File) => {
    setRestoring(true);
    setStatusMessage(null);
    try {
      const res = await restoreBackupFile(file);
      await onRefreshContext();
      setStatusMessage({
        type: 'success',
        text: `Database restored (${res.format.toUpperCase()} backup, ${res.records} option chain records).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Backup restore failed.',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleResetDb = async () => {
    if (resetConfirmText !== 'RESET_ALL_DATA') return;
    setStatusMessage(null);
    try {
      await resetAllDatabaseData();
      setResetConfirmText('');
      await onRefreshContext();
      setStatusMessage({
        type: 'success',
        text: 'All option chain, trading day, summary, and upload history tables have been cleared.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Reset failed.',
      });
    }
  };

  const hasSlice = Boolean(selectedTradeDate && selectedExpiry);

  return (
    <div className="space-y-5">
      {statusMessage && (
        <div
          className={`rounded-lg border p-4 flex items-start gap-3 text-sm ${
            statusMessage.type === 'success'
              ? 'bg-emerald-950/30 border-emerald-800/70 text-emerald-200'
              : 'bg-rose-950/30 border-rose-800/70 text-rose-200'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Application Preferences */}
        <Panel
          title="Application Preferences"
          subtitle="Persisted locally in SQLite app_settings table"
        >
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Default Instrument
              </label>
              <input
                type="text"
                value={defaultInstrument}
                onChange={(e) => setDefaultInstrument(e.target.value.toUpperCase())}
                className="w-full bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Default Duplicate Record Policy
              </label>
              <select
                value={defaultDuplicatePolicy}
                onChange={(e) => setDefaultDuplicatePolicy(e.target.value as DuplicatePolicy)}
                className="w-full bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="skip">Skip duplicate records</option>
                <option value="replace">Replace existing records</option>
                <option value="cancel">Prompt / Cancel</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Option Chain Page Size
                </label>
                <select
                  value={tablePageSize}
                  onChange={(e) => setTablePageSize(Number(e.target.value))}
                  className="w-full bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                >
                  <option value={15}>15 rows</option>
                  <option value={25}>25 rows</option>
                  <option value={50}>50 rows</option>
                  <option value={100}>100 rows</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  ATM Range Default (Strikes)
                </label>
                <input
                  type="number"
                  min={5}
                  max={50}
                  value={atmRangeDefault}
                  onChange={(e) => setAtmRangeDefault(Number(e.target.value))}
                  className="w-full bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </form>
        </Panel>

        {/* Export & Manual Google Drive Backup */}
        <Panel
          title="CSV Export & Database Backup"
          subtitle="Download local backups for manual Google Drive archival or restore from backup"
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-300">
                Active Slice Exports ({selectedInstrument} · {selectedTradeDate || 'No date'} · Exp{' '}
                {selectedExpiry || 'None'})
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={
                    hasSlice
                      ? `/api/export/option-chain?tradeDate=${encodeURIComponent(
                          selectedTradeDate
                        )}&expiryDate=${encodeURIComponent(
                          selectedExpiry
                        )}&instrument=${encodeURIComponent(selectedInstrument)}&format=csv`
                      : '#'
                  }
                  onClick={(e) => !hasSlice && e.preventDefault()}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium ${
                    hasSlice
                      ? 'border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-slate-200'
                      : 'border-slate-800 bg-[#0B101B] text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Normalized Chain CSV</span>
                </a>

                <a
                  href={
                    hasSlice
                      ? `/api/export/summary?tradeDate=${encodeURIComponent(
                          selectedTradeDate
                        )}&expiryDate=${encodeURIComponent(
                          selectedExpiry
                        )}&instrument=${encodeURIComponent(selectedInstrument)}&format=csv`
                      : '#'
                  }
                  onClick={(e) => !hasSlice && e.preventDefault()}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium ${
                    hasSlice
                      ? 'border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-slate-200'
                      : 'border-slate-800 bg-[#0B101B] text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Analysis Summary CSV</span>
                </a>

                <a
                  href={
                    hasSlice
                      ? `/api/export/option-chain?tradeDate=${encodeURIComponent(
                          selectedTradeDate
                        )}&expiryDate=${encodeURIComponent(
                          selectedExpiry
                        )}&instrument=${encodeURIComponent(selectedInstrument)}&format=xls`
                      : '#'
                  }
                  onClick={(e) => !hasSlice && e.preventDefault()}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium ${
                    hasSlice
                      ? 'border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-slate-200'
                      : 'border-slate-800 bg-[#0B101B] text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Excel Workbook (.xls)</span>
                </a>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="text-xs font-medium text-slate-300">
                Full Local Database Backup (SQLite & JSON)
              </div>
              <p className="text-xs text-slate-400">
                Creates a date-wise snapshot in local <span className="font-mono">data/backups/YYYY-MM-DD/</span> and downloads a copy you can manually upload to Google Drive.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href="/api/backup/sqlite"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Download SQLite (.db)</span>
                </a>
                <a
                  href="/api/backup/json"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-xs font-medium text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download JSON Backup</span>
                </a>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="text-xs font-medium text-slate-300">Restore from Backup</div>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".db,.sqlite,.sqlite3,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleRestoreUpload(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={restoring}
                onClick={() => restoreInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-400" />
                <span>{restoring ? 'Validating & Restoring...' : 'Select .db or .json Backup'}</span>
              </button>
            </div>
          </div>
        </Panel>
      </div>

      {/* Danger Zone */}
      <Panel
        title="Clear Local Database"
        subtitle="Permanently remove all imported option chain rows, summaries, and upload history"
      >
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={resetConfirmText}
            onChange={(e) => setResetConfirmText(e.target.value)}
            placeholder='Type "RESET_ALL_DATA" to confirm'
            className="w-64 bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-rose-500"
          />
          <button
            type="button"
            disabled={resetConfirmText !== 'RESET_ALL_DATA'}
            onClick={handleResetDb}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset All Data</span>
          </button>
        </div>
      </Panel>
    </div>
  );
}
