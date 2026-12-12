import React, { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Search,
} from 'lucide-react';
import { fetchOptionChainPage, type PaginatedOptionChainResponse } from '../api/client';
import type { FullAnalyticsResponse } from '../types';
import {
  formatNumber,
  formatPrice,
  formatSignedNumber,
  formatStrike,
} from '../utils/formatters';
import { EmptyDataState, ErrorBanner, LoadingSkeleton, Panel } from '../components/SharedUi';
import type { PageId } from '../components/Layout';

interface OptionChainPageProps {
  tradeDate: string;
  expiryDate: string;
  instrument: string;
  defaultPageSize: number;
  analytics: FullAnalyticsResponse | null;
  onNavigate: (page: PageId) => void;
}

export function OptionChainPage({
  tradeDate,
  expiryDate,
  instrument,
  defaultPageSize,
  analytics,
  onNavigate,
}: OptionChainPageProps) {
  const [search, setSearch] = useState('');
  const [minStrike, setMinStrike] = useState('');
  const [maxStrike, setMaxStrike] = useState('');
  const [sortBy, setSortBy] = useState('strike_price');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize || 25);

  const [data, setData] = useState<PaginatedOptionChainResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [tradeDate, expiryDate, instrument, search, minStrike, maxStrike]);

  useEffect(() => {
    if (!tradeDate || !expiryDate) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchOptionChainPage({
      tradeDate,
      expiryDate,
      instrument,
      search,
      minStrike,
      maxStrike,
      sortBy,
      sortDir,
      page,
      pageSize,
    })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load option chain');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tradeDate, expiryDate, instrument, search, minStrike, maxStrike, sortBy, sortDir, page, pageSize]);

  if (!tradeDate || !expiryDate) {
    return (
      <EmptyDataState
        title="No Option Chain Selected"
        description="Upload an EOD option chain CSV to inspect strike-wise CALLS and PUTS, ATM highlighting, ITM/OTM status, and OI concentration."
        onUploadClick={() => onNavigate('upload')}
      />
    );
  }

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'strike_price' ? 'asc' : 'desc');
    }
  };

  const applyAroundAtm = () => {
    const atm = analytics?.summary.atm_strike;
    if (!atm) return;
    setMinStrike(String(atm - 500));
    setMaxStrike(String(atm + 500));
  };

  const summary = data?.summary ?? analytics?.summary;

  const SortHeader = ({
    col,
    label,
    align = 'right',
  }: {
    col: string;
    label: string;
    align?: 'right' | 'center';
  }) => (
    <th className={`py-2.5 px-2 font-medium whitespace-nowrap ${align === 'center' ? 'text-center' : 'text-right'}`}>
      <button
        type="button"
        onClick={() => toggleSort(col)}
        className={`inline-flex items-center gap-1 hover:text-slate-100 cursor-pointer ${
          sortBy === col ? 'text-blue-400' : 'text-slate-400'
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="w-3 h-3" />
      </button>
    </th>
  );

  return (
    <div className="space-y-4">
      {/* Filter & Controls Toolbar */}
      <Panel
        title="Option Chain Matrix"
        subtitle={
          summary
            ? `${summary.instrument} · Trade ${summary.trade_date} · Exp ${summary.expiry_date} · Spot ${
                summary.spot_price !== null ? formatPrice(summary.spot_price) : 'N/A'
              }`
            : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/export/option-chain?tradeDate=${encodeURIComponent(
                tradeDate
              )}&expiryDate=${encodeURIComponent(expiryDate)}&instrument=${encodeURIComponent(
                instrument
              )}&format=csv`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-xs text-slate-200 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              <span>Export CSV</span>
            </a>
            <a
              href={`/api/export/option-chain?tradeDate=${encodeURIComponent(
                tradeDate
              )}&expiryDate=${encodeURIComponent(expiryDate)}&instrument=${encodeURIComponent(
                instrument
              )}&format=xls`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-xs text-slate-200 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Export Excel</span>
            </a>
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search strike..."
                className="pl-8 pr-3 py-1.5 w-36 bg-[#0B101B] border border-slate-700 rounded-md text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <input
              type="number"
              value={minStrike}
              onChange={(e) => setMinStrike(e.target.value)}
              placeholder="Min strike"
              className="px-2.5 py-1.5 w-28 bg-[#0B101B] border border-slate-700 rounded-md text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
            />
            <input
              type="number"
              value={maxStrike}
              onChange={(e) => setMaxStrike(e.target.value)}
              placeholder="Max strike"
              className="px-2.5 py-1.5 w-28 bg-[#0B101B] border border-slate-700 rounded-md text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
            />

            {summary?.atm_strike && (
              <button
                type="button"
                onClick={applyAroundAtm}
                className="px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-xs text-amber-300 cursor-pointer whitespace-nowrap"
              >
                ATM ±500
              </button>
            )}
            {(search || minStrike || maxStrike) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setMinStrike('');
                  setMaxStrike('');
                }}
                className="px-2.5 py-1.5 rounded-md text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
            <span>Highlighted:</span>
            <span className="text-amber-300 font-medium">ATM Strike</span>
            <span className="text-rose-300 font-medium">Highest CE OI / Add</span>
            <span className="text-emerald-300 font-medium">Highest PE OI / Add</span>
            <span className="text-blue-300">Shaded = ITM</span>
          </div>
        </div>
      </Panel>

      {error && <ErrorBanner message={error} />}

      {loading && !data ? (
        <LoadingSkeleton />
      ) : !data || data.rows.length === 0 ? (
        <EmptyDataState
          title="No Matching Strikes"
          description="No strikes match the active filter criteria or no CSV has been uploaded for this date and expiry."
        />
      ) : (
        <div className="bg-[#0E1420] border border-slate-800/90 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#0B101B] border-b border-slate-800 text-[11px] font-semibold tracking-wide">
                  <th colSpan={7} className="py-2 px-3 text-center text-rose-400 border-r border-slate-800">
                    CALLS (CE)
                  </th>
                  <th className="py-2 px-3 text-center text-slate-200 bg-[#131B2B] border-r border-slate-800">
                    STRIKE
                  </th>
                  <th colSpan={7} className="py-2 px-3 text-center text-emerald-400">
                    PUTS (PE)
                  </th>
                </tr>
                <tr className="bg-[#0B101B] border-b border-slate-800">
                  <SortHeader col="ce_oi" label="OI" />
                  <SortHeader col="ce_change_in_oi" label="Chng OI" />
                  <SortHeader col="ce_volume" label="Vol" />
                  <SortHeader col="ce_iv" label="IV" />
                  <SortHeader col="ce_ltp" label="LTP" />
                  <th className="py-2.5 px-2 text-right font-medium text-slate-400">Chng</th>
                  <th className="py-2.5 px-2 text-right font-medium text-slate-400 border-r border-slate-800">
                    Bid / Ask
                  </th>

                  <SortHeader col="strike_price" label="Strike" align="center" />

                  <th className="py-2.5 px-2 text-right font-medium text-slate-400 border-l border-slate-800">
                    Bid / Ask
                  </th>
                  <th className="py-2.5 px-2 text-right font-medium text-slate-400">Chng</th>
                  <SortHeader col="pe_ltp" label="LTP" />
                  <SortHeader col="pe_iv" label="IV" />
                  <SortHeader col="pe_volume" label="Vol" />
                  <SortHeader col="pe_change_in_oi" label="Chng OI" />
                  <SortHeader col="pe_oi" label="OI" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                {data.rows.map((row) => {
                  const isHighestCeOi =
                    summary?.highest_ce_oi_strike === row.strike_price &&
                    row.ce?.oi !== null &&
                    row.ce?.oi !== undefined;
                  const isHighestPeOi =
                    summary?.highest_pe_oi_strike === row.strike_price &&
                    row.pe?.oi !== null &&
                    row.pe?.oi !== undefined;
                  const isHighestCeAdd =
                    summary?.highest_ce_oi_add_strike === row.strike_price;
                  const isHighestPeAdd =
                    summary?.highest_pe_oi_add_strike === row.strike_price;

                  const ceItmBg = row.ce?.is_itm ? 'bg-blue-950/20' : '';
                  const peItmBg = row.pe?.is_itm ? 'bg-blue-950/20' : '';

                  return (
                    <tr
                      key={row.strike_price}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        row.is_atm ? 'ring-1 ring-inset ring-amber-500/50 bg-amber-950/15' : ''
                      }`}
                    >
                      {/* CALLS */}
                      <td
                        className={`py-2 px-2 text-right ${ceItmBg} ${
                          isHighestCeOi
                            ? 'bg-rose-950/50 text-rose-200 font-semibold'
                            : 'text-slate-200'
                        }`}
                      >
                        {formatNumber(row.ce?.oi)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${ceItmBg} ${
                          isHighestCeAdd
                            ? 'bg-rose-900/40 text-rose-200 font-semibold'
                            : (row.ce?.change_in_oi ?? 0) > 0
                              ? 'text-emerald-400'
                              : (row.ce?.change_in_oi ?? 0) < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(row.ce?.change_in_oi)}
                      </td>
                      <td className={`py-2 px-2 text-right text-slate-300 ${ceItmBg}`}>
                        {formatNumber(row.ce?.volume)}
                      </td>
                      <td className={`py-2 px-2 text-right text-slate-300 ${ceItmBg}`}>
                        {formatPrice(row.ce?.iv)}
                      </td>
                      <td className={`py-2 px-2 text-right text-slate-100 font-medium ${ceItmBg}`}>
                        {formatPrice(row.ce?.ltp)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${ceItmBg} ${
                          (row.ce?.price_change ?? 0) > 0
                            ? 'text-emerald-400'
                            : (row.ce?.price_change ?? 0) < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(row.ce?.price_change, 2)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right text-slate-400 border-r border-slate-800 whitespace-nowrap ${ceItmBg}`}
                      >
                        {formatPrice(row.ce?.bid_price)} / {formatPrice(row.ce?.ask_price)}
                      </td>

                      {/* STRIKE */}
                      <td
                        className={`py-2 px-3 text-center font-semibold border-r border-slate-800 ${
                          row.is_atm
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-[#131B2B] text-slate-100'
                        }`}
                      >
                        {formatStrike(row.strike_price)}
                        {row.is_atm && (
                          <span className="ml-1.5 text-[10px] font-sans text-amber-300">ATM</span>
                        )}
                      </td>

                      {/* PUTS */}
                      <td
                        className={`py-2 px-2 text-right text-slate-400 whitespace-nowrap ${peItmBg}`}
                      >
                        {formatPrice(row.pe?.bid_price)} / {formatPrice(row.pe?.ask_price)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${peItmBg} ${
                          (row.pe?.price_change ?? 0) > 0
                            ? 'text-emerald-400'
                            : (row.pe?.price_change ?? 0) < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(row.pe?.price_change, 2)}
                      </td>
                      <td className={`py-2 px-2 text-right text-slate-100 font-medium ${peItmBg}`}>
                        {formatPrice(row.pe?.ltp)}
                      </td>
                      <td className={`py-2 px-2 text-right text-slate-300 ${peItmBg}`}>
                        {formatPrice(row.pe?.iv)}
                      </td>
                      <td className={`py-2 px-2 text-right text-slate-300 ${peItmBg}`}>
                        {formatNumber(row.pe?.volume)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${peItmBg} ${
                          isHighestPeAdd
                            ? 'bg-emerald-900/40 text-emerald-200 font-semibold'
                            : (row.pe?.change_in_oi ?? 0) > 0
                              ? 'text-emerald-400'
                              : (row.pe?.change_in_oi ?? 0) < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(row.pe?.change_in_oi)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${peItmBg} ${
                          isHighestPeOi
                            ? 'bg-emerald-950/50 text-emerald-200 font-semibold'
                            : 'text-slate-200'
                        }`}
                      >
                        {formatNumber(row.pe?.oi)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-slate-800 bg-[#0B101B] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <div className="font-mono tabular-nums">
              Showing page {data.pagination.page} of {data.pagination.totalPages} (
              {data.pagination.totalRows} strikes)
            </div>
            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="bg-[#0E1420] border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
              >
                <option value={15}>15 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>

              <button
                type="button"
                disabled={data.pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded border border-slate-700 bg-[#0E1420] hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                aria-label="Previous Page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={data.pagination.page >= data.pagination.totalPages}
                onClick={() => setPage((p) => Math.min(data.pagination.totalPages, p + 1))}
                className="p-1.5 rounded border border-slate-700 bg-[#0E1420] hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                aria-label="Next Page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
