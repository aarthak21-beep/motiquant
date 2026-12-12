import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchHistoricalComparison } from '../api/client';
import type { HistoricalComparisonResponse, HistoricalTrendPoint } from '../types';
import {
  formatCompactOi,
  formatDateReadable,
  formatNumber,
  formatPcr,
  formatPrice,
  formatSignedNumber,
  formatStrike,
} from '../utils/formatters';
import { EmptyDataState, ErrorBanner, KpiCard, Panel } from '../components/SharedUi';
import type { PageId } from '../components/Layout';

interface HistoricalAnalysisPageProps {
  expiryDate: string;
  instrument: string;
  availableDates: string[];
  trend: HistoricalTrendPoint[];
  onNavigate: (page: PageId) => void;
}

export function HistoricalAnalysisPage({
  expiryDate,
  instrument,
  availableDates,
  trend,
  onNavigate,
}: HistoricalAnalysisPageProps) {
  const sortedAsc = [...availableDates].sort((a, b) => a.localeCompare(b));
  const [dateA, setDateA] = useState<string>(sortedAsc[0] || '');
  const [dateB, setDateB] = useState<string>(sortedAsc[sortedAsc.length - 1] || '');
  const [comparison, setComparison] = useState<HistoricalComparisonResponse | null>(null);
  const [loadingComp, setLoadingComp] = useState(false);
  const [compError, setCompError] = useState<string | null>(null);

  useEffect(() => {
    const asc = [...availableDates].sort((a, b) => a.localeCompare(b));
    if (asc.length >= 2) {
      setDateA(asc[asc.length - 2]);
      setDateB(asc[asc.length - 1]);
    } else if (asc.length === 1) {
      setDateA(asc[0]);
      setDateB(asc[0]);
    } else {
      setDateA('');
      setDateB('');
    }
  }, [expiryDate, instrument, availableDates.join(',')]);

  useEffect(() => {
    if (!dateA || !dateB || !expiryDate) {
      setComparison(null);
      return;
    }
    let cancelled = false;
    setLoadingComp(true);
    setCompError(null);

    fetchHistoricalComparison(dateA, dateB, expiryDate, instrument)
      .then((res) => {
        if (!cancelled) setComparison(res);
      })
      .catch((err) => {
        if (!cancelled) setCompError(err instanceof Error ? err.message : 'Comparison error');
      })
      .finally(() => {
        if (!cancelled) setLoadingComp(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dateA, dateB, expiryDate, instrument]);

  if (!expiryDate || availableDates.length === 0) {
    return (
      <EmptyDataState
        title="No Historical Records for Selected Expiry"
        description="Upload daily EOD CSV files for the same expiry date to track OI changes, PCR trends, Max Pain shifts, and strike-wise historical movement."
        onUploadClick={() => onNavigate('upload')}
      />
    );
  }

  const trendChartData = trend.map((t) => ({
    label: formatDateReadable(t.trade_date),
    ceOi: t.total_ce_oi ?? 0,
    peOi: t.total_pe_oi ?? 0,
    pcrOi: t.pcr_oi !== null ? Number(t.pcr_oi.toFixed(3)) : null,
    maxPain: t.max_pain,
  }));

  const sumA = comparison?.summary_a;
  const sumB = comparison?.summary_b;

  const spotDelta =
    sumA?.spot_price !== null &&
    sumA?.spot_price !== undefined &&
    sumB?.spot_price !== null &&
    sumB?.spot_price !== undefined
      ? sumB.spot_price - sumA.spot_price
      : null;

  const ceDelta =
    sumA?.total_ce_oi !== null &&
    sumA?.total_ce_oi !== undefined &&
    sumB?.total_ce_oi !== null &&
    sumB?.total_ce_oi !== undefined
      ? sumB.total_ce_oi - sumA.total_ce_oi
      : null;

  const peDelta =
    sumA?.total_pe_oi !== null &&
    sumA?.total_pe_oi !== undefined &&
    sumB?.total_pe_oi !== null &&
    sumB?.total_pe_oi !== undefined
      ? sumB.total_pe_oi - sumA.total_pe_oi
      : null;

  const pcrDelta =
    sumA?.pcr_oi !== null &&
    sumA?.pcr_oi !== undefined &&
    sumB?.pcr_oi !== null &&
    sumB?.pcr_oi !== undefined
      ? sumB.pcr_oi - sumA.pcr_oi
      : null;

  const maxPainDelta =
    sumA?.max_pain !== null &&
    sumA?.max_pain !== undefined &&
    sumB?.max_pain !== null &&
    sumB?.max_pain !== undefined
      ? sumB.max_pain - sumA.max_pain
      : null;

  const movementChartData = (comparison?.strike_movements ?? []).map((m) => ({
    strike: m.strike_price,
    ceDiff: m.ce_oi_diff ?? 0,
    peDiff: m.pe_oi_diff ?? 0,
  }));

  return (
    <div className="space-y-5">
      {/* Expiry Lock Notice & Trend Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel
          title="Historical Total OI Comparison"
          subtitle={`${instrument} · Expiry ${formatDateReadable(
            expiryDate
          )} (strictly isolated to this expiry)`}
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => formatCompactOi(Number(v))}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  width={62}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B101B',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                  formatter={(v: unknown, n: unknown) => [
                    formatCompactOi(Number(v)),
                    n === 'ceOi' ? 'Total Call OI' : 'Total Put OI',
                  ]}
                />
                <Legend formatter={(v) => (v === 'ceOi' ? 'Total Call OI' : 'Total Put OI')} />
                <Bar dataKey="ceOi" fill="#EF4444" radius={[2, 2, 0, 0]} />
                <Bar dataKey="peOi" fill="#10B981" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Historical PCR & Max Pain Trend"
          subtitle={`Daily evolution for expiry ${formatDateReadable(expiryDate)}`}
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  width={44}
                  domain={['auto', 'auto']}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: '#F59E0B', fontSize: 11 }}
                  width={56}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B101B',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Legend />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="pcrOi"
                  name="OI PCR"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="maxPain"
                  name="Max Pain"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Compare Two Dates Controls */}
      <Panel
        title="Compare Two Trading Dates"
        subtitle={`Side-by-side comparison within expiry ${formatDateReadable(expiryDate)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-slate-400">Baseline (A):</span>
              <select
                value={dateA}
                onChange={(e) => setDateA(e.target.value)}
                className="bg-[#0B101B] border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100"
              >
                {sortedAsc.map((d) => (
                  <option key={d} value={d}>
                    {formatDateReadable(d)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-slate-400">Target (B):</span>
              <select
                value={dateB}
                onChange={(e) => setDateB(e.target.value)}
                className="bg-[#0B101B] border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100"
              >
                {sortedAsc.map((d) => (
                  <option key={d} value={d}>
                    {formatDateReadable(d)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        }
      >
        {compError && <ErrorBanner message={compError} />}

        {availableDates.length < 2 ? (
          <p className="text-xs text-slate-400">
            Only 1 trading date is currently stored for expiry {formatDateReadable(expiryDate)}. Upload another day&apos;s CSV for the same expiry to compare day-over-day shifts.
          </p>
        ) : loadingComp && !comparison ? (
          <p className="text-xs text-slate-400">Loading comparison...</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <KpiCard
              label="Spot Change (B - A)"
              value={spotDelta !== null ? formatSignedNumber(spotDelta, 2) : 'N/A'}
              subvalue={`${formatPrice(sumA?.spot_price)} → ${formatPrice(sumB?.spot_price)}`}
              tone={
                spotDelta === null ? 'neutral' : spotDelta >= 0 ? 'positive' : 'negative'
              }
            />
            <KpiCard
              label="Total Call OI Delta"
              value={ceDelta !== null ? formatSignedNumber(ceDelta) : 'N/A'}
              subvalue={`${formatCompactOi(sumA?.total_ce_oi)} → ${formatCompactOi(
                sumB?.total_ce_oi
              )}`}
            />
            <KpiCard
              label="Total Put OI Delta"
              value={peDelta !== null ? formatSignedNumber(peDelta) : 'N/A'}
              subvalue={`${formatCompactOi(sumA?.total_pe_oi)} → ${formatCompactOi(
                sumB?.total_pe_oi
              )}`}
            />
            <KpiCard
              label="PCR Change"
              value={pcrDelta !== null ? formatSignedNumber(pcrDelta, 2) : 'N/A'}
              subvalue={`${formatPcr(sumA?.pcr_oi)} → ${formatPcr(sumB?.pcr_oi)}`}
              tone={
                pcrDelta === null ? 'neutral' : pcrDelta >= 0 ? 'positive' : 'negative'
              }
            />
            <KpiCard
              label="Max Pain Shift"
              value={maxPainDelta !== null ? formatSignedNumber(maxPainDelta) : 'N/A'}
              subvalue={`${formatStrike(sumA?.max_pain)} → ${formatStrike(sumB?.max_pain)}`}
              tone="accent"
            />
          </div>
        )}
      </Panel>

      {comparison && availableDates.length >= 1 && (
        <>
          {/* Historical S&R & Strike Movement Chart */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <Panel
              title="Strike-Wise OI Net Shift (Date B minus Date A)"
              subtitle="Change in Call OI and Put OI between the two selected dates"
              className="xl:col-span-7"
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={movementChartData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                    <XAxis dataKey="strike" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                    <YAxis
                      tickFormatter={(v) => formatCompactOi(Number(v))}
                      tick={{ fill: '#94A3B8', fontSize: 11 }}
                      width={62}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B101B',
                        border: '1px solid #334155',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                      formatter={(v: unknown, n: unknown) => [
                        formatSignedNumber(Number(v)),
                        n === 'ceDiff' ? 'CE OI Net Shift' : 'PE OI Net Shift',
                      ]}
                    />
                    <Legend
                      formatter={(v) => (v === 'ceDiff' ? 'CE OI Shift' : 'PE OI Shift')}
                    />
                    <ReferenceLine y={0} stroke="#475569" />
                    <Bar dataKey="ceDiff" fill="#F87171" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="peDiff" fill="#34D399" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Historical Support & Resistance Shift"
              subtitle={`Top OI levels on ${formatDateReadable(dateA)} vs ${formatDateReadable(
                dateB
              )}`}
              className="xl:col-span-5"
            >
              <div className="space-y-4 text-xs">
                <div>
                  <div className="font-semibold text-rose-400 mb-1.5">
                    Call OI Resistance Comparison
                  </div>
                  <div className="grid grid-cols-2 gap-3 bg-[#0B101B] border border-slate-800 rounded p-3">
                    <div>
                      <div className="text-slate-400 mb-1">{formatDateReadable(dateA)}</div>
                      {comparison.sr_a.resistance.slice(0, 3).map((r) => (
                        <div key={r.strike_price} className="font-mono flex justify-between py-0.5">
                          <span>{formatStrike(r.strike_price)}</span>
                          <span className="text-slate-400">{formatCompactOi(r.oi)}</span>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="text-slate-400 mb-1">{formatDateReadable(dateB)}</div>
                      {comparison.sr_b.resistance.slice(0, 3).map((r) => (
                        <div key={r.strike_price} className="font-mono flex justify-between py-0.5">
                          <span>{formatStrike(r.strike_price)}</span>
                          <span className="text-slate-400">{formatCompactOi(r.oi)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-emerald-400 mb-1.5">
                    Put OI Support Comparison
                  </div>
                  <div className="grid grid-cols-2 gap-3 bg-[#0B101B] border border-slate-800 rounded p-3">
                    <div>
                      <div className="text-slate-400 mb-1">{formatDateReadable(dateA)}</div>
                      {comparison.sr_a.support.slice(0, 3).map((p) => (
                        <div key={p.strike_price} className="font-mono flex justify-between py-0.5">
                          <span>{formatStrike(p.strike_price)}</span>
                          <span className="text-slate-400">{formatCompactOi(p.oi)}</span>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="text-slate-400 mb-1">{formatDateReadable(dateB)}</div>
                      {comparison.sr_b.support.slice(0, 3).map((p) => (
                        <div key={p.strike_price} className="font-mono flex justify-between py-0.5">
                          <span>{formatStrike(p.strike_price)}</span>
                          <span className="text-slate-400">{formatCompactOi(p.oi)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </Panel>
          </div>

          {/* Strike Movement Table */}
          <Panel title="Strike-Wise Historical OI Movement Table">
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-[#0B101B] border-b border-slate-800">
                  <tr className="text-slate-400">
                    <th className="py-2 px-2 text-left font-medium">Strike</th>
                    <th className="py-2 px-2 text-right font-medium">CE OI (A)</th>
                    <th className="py-2 px-2 text-right font-medium">CE OI (B)</th>
                    <th className="py-2 px-2 text-right font-medium">CE OI Diff</th>
                    <th className="py-2 px-2 text-right font-medium">CE LTP (A → B)</th>
                    <th className="py-2 px-2 text-right font-medium">PE OI (A)</th>
                    <th className="py-2 px-2 text-right font-medium">PE OI (B)</th>
                    <th className="py-2 px-2 text-right font-medium">PE OI Diff</th>
                    <th className="py-2 px-2 text-right font-medium">PE LTP (A → B)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                  {comparison.strike_movements.map((m) => (
                    <tr key={m.strike_price} className="hover:bg-slate-800/30">
                      <td className="py-2 px-2 font-semibold text-slate-100">
                        {formatStrike(m.strike_price)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-300">
                        {formatNumber(m.date_a_ce_oi)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {formatNumber(m.date_b_ce_oi)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-medium ${
                          (m.ce_oi_diff ?? 0) > 0
                            ? 'text-emerald-400'
                            : (m.ce_oi_diff ?? 0) < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(m.ce_oi_diff)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-400 whitespace-nowrap">
                        {formatPrice(m.date_a_ce_ltp)} → {formatPrice(m.date_b_ce_ltp)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-300">
                        {formatNumber(m.date_a_pe_oi)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {formatNumber(m.date_b_pe_oi)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-medium ${
                          (m.pe_oi_diff ?? 0) > 0
                            ? 'text-emerald-400'
                            : (m.pe_oi_diff ?? 0) < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(m.pe_oi_diff)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-400 whitespace-nowrap">
                        {formatPrice(m.date_a_pe_ltp)} → {formatPrice(m.date_b_pe_ltp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
