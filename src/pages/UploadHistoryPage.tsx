import React, { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { deleteUploadEntry, fetchUploadHistory } from '../api/client';
import type { UploadHistoryEntry } from '../types';
import { formatDateReadable, formatPrice } from '../utils/formatters';
import { EmptyDataState, ErrorBanner, Panel } from '../components/SharedUi';
import type { PageId } from '../components/Layout';

interface UploadHistoryPageProps {
  onNavigate: (page: PageId) => void;
  onSelectSlice: (tradeDate: string, expiryDate: string, instrument: string) => void;
  onRefreshContext: () => Promise<void>;
}

export function UploadHistoryPage({
  onNavigate,
  onSelectSlice,
  onRefreshContext,
}: UploadHistoryPageProps) {
  const [uploads, setUploads] = useState<UploadHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const loadUploads = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchUploadHistory();
      setUploads(res.uploads);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load upload history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUploads();
  }, []);

  const handleDelete = async (id: number, deleteData: boolean) => {
    try {
      await deleteUploadEntry(id, deleteData);
      setConfirmDeleteId(null);
      await loadUploads();
      await onRefreshContext();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete record');
    }
  };

  if (loading) {
    return (
      <Panel title="Upload History">
        <p className="text-xs text-slate-400">Loading upload log...</p>
      </Panel>
    );
  }

  if (uploads.length === 0) {
    return (
      <EmptyDataState
        title="No CSV Uploads Yet"
        description="Every imported CSV file is logged here along with its original preserved CSV file, row counts, and duplicate resolution policy."
        onUploadClick={() => onNavigate('upload')}
      />
    );
  }

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} onRetry={loadUploads} />}

      <Panel
        title="Preserved CSV Upload History"
        subtitle={`${uploads.length} recorded import${uploads.length === 1 ? '' : 's'} in SQLite`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 px-2 text-left font-medium">Filename</th>
                <th className="py-2.5 px-2 text-left font-medium">Instrument</th>
                <th className="py-2.5 px-2 text-left font-medium">Trade Date</th>
                <th className="py-2.5 px-2 text-left font-medium">Expiry</th>
                <th className="py-2.5 px-2 text-right font-medium">Spot</th>
                <th className="py-2.5 px-2 text-right font-medium">Inserted</th>
                <th className="py-2.5 px-2 text-right font-medium">Replaced</th>
                <th className="py-2.5 px-2 text-right font-medium">Skipped</th>
                <th className="py-2.5 px-2 text-left font-medium">Policy</th>
                <th className="py-2.5 px-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {uploads.map((u) => (
                <tr key={u.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 px-2 font-medium text-slate-100 max-w-[200px] truncate">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSlice(u.trade_date, u.expiry_date, u.instrument);
                        onNavigate('dashboard');
                      }}
                      className="hover:text-blue-400 text-left cursor-pointer"
                      title="Open in Dashboard"
                    >
                      {u.filename}
                    </button>
                  </td>
                  <td className="py-2.5 px-2 text-slate-300">{u.instrument}</td>
                  <td className="py-2.5 px-2 font-mono text-slate-200">
                    {formatDateReadable(u.trade_date)}
                  </td>
                  <td className="py-2.5 px-2 font-mono text-slate-200">
                    {formatDateReadable(u.expiry_date)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                    {u.spot_price !== null ? formatPrice(u.spot_price) : 'N/A'}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-400">
                    {u.inserted_count}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-blue-400">
                    {u.replaced_count}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                    {u.skipped_count}
                  </td>
                  <td className="py-2.5 px-2 text-slate-300 capitalize">{u.duplicate_policy}</td>
                  <td className="py-2.5 px-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {u.original_file_path && (
                        <a
                          href={`/api/uploads/${u.id}/download`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-slate-200"
                          title="Download original uploaded CSV"
                        >
                          <Download className="w-3 h-3" />
                          <span>Original</span>
                        </a>
                      )}
                      {confirmDeleteId === u.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDelete(u.id, true)}
                            className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] cursor-pointer"
                          >
                            Delete Data + Log
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(u.id, false)}
                            className="px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-100 text-[11px] cursor-pointer"
                          >
                            Log Only
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-1 text-slate-400 text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(u.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                          title="Delete upload entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
