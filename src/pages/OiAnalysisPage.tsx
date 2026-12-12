import React, { useState } from 'react';
import {
  Area,
  AreaChart,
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
import type { FullAnalyticsResponse } from '../types';
import {
  formatCompactOi,
  formatNumber,
  formatPrice,
  formatSignedNumber,
  formatStrike,
} from '../utils/formatters';
import { BuildupText, EmptyDataState, LoadingSkeleton, Panel } from '../components/SharedUi';
import type { PageId } from '../components/Layout';

interface OiAnalysisPageProps {
  analytics: FullAnalyticsResponse | null;
  loading: boolean;
  onNavigate: (page: PageId) => void;
}

export function OiAnalysisPage({ analytics, loading, onNavigate }: OiAnalysisPageProps) {
  const [buildupFilter, setBuildupFilter] = useState<'ALL' | 'CE' | 'PE'>('ALL');

  if (loading) return <LoadingSkeleton />;
  if (!analytics || analytics.strikes.length === 0) {
    return (
      <EmptyDataState
        title="No Open Interest Data Available"
        description="Upload an EOD option chain CSV to analyze strike-wise OI, OI change, volume, IV skew, LTP distribution, and buildup classification."
        onUploadClick={() => onNavigate('upload')}
      />
    );
  }

  const s = analytics.summary;
  const chartData = analytics.strikes.map((r) => ({
    strike: r.strike_price,
    ceOi: r.ce?.oi ?? 0,
    peOi: r.pe?.oi ?? 0,
    ceChng: r.ce?.change_in_oi ?? 0,
    peChng: r.pe?.change_in_oi ?? 0,
    ceVol: r.ce?.volume ?? 0,
    peVol: r.pe?.volume ?? 0,
    ceIv: r.ce?.iv ?? null,
    peIv: r.pe?.iv ?? null,
    ceLtp: r.ce?.ltp ?? null,
    peLtp: r.pe?.ltp ?? null,
  }));

  return (
    <div className="space-y-5">
      {/* Row 1: CE vs PE OI & Change in OI */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel title="CE vs PE Open Interest" subtitle="Strike-wise outstanding Call & Put OI">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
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
                  formatter={(val: unknown, name: unknown) => [
                    formatNumber(Number(val)),
                    name === 'ceOi' ? 'Call OI' : 'Put OI',
                  ]}
                />
                <Legend formatter={(v) => (v === 'ceOi' ? 'Call OI' : 'Put OI')} />
                {s.atm_strike !== null && (
                  <ReferenceLine x={s.atm_strike} stroke="#F59E0B" strokeDasharray="4 4" />
                )}
                <Bar dataKey="ceOi" fill="#EF4444" radius={[2, 2, 0, 0]} />
                <Bar dataKey="peOi" fill="#10B981" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="CE vs PE Change in OI" subtitle="Net additions and unwindings per strike">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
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
                  formatter={(val: unknown, name: unknown) => [
                    formatSignedNumber(Number(val)),
                    name === 'ceChng' ? 'Call Chng OI' : 'Put Chng OI',
                  ]}
                />
                <Legend formatter={(v) => (v === 'ceChng' ? 'Call Chng OI' : 'Put Chng OI')} />
                <ReferenceLine y={0} stroke="#475569" />
                <Bar dataKey="ceChng" fill="#F87171" radius={[2, 2, 0, 0]} />
                <Bar dataKey="peChng" fill="#34D399" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Row 2: Strike-wise Volume & IV Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel title="Strike-wise Volume" subtitle="Trading turnover across Call and Put contracts">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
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
                  formatter={(val: unknown, name: unknown) => [
                    formatNumber(Number(val)),
                    name === 'ceVol' ? 'Call Volume' : 'Put Volume',
                  ]}
                />
                <Legend formatter={(v) => (v === 'ceVol' ? 'Call Volume' : 'Put Volume')} />
                <Bar dataKey="ceVol" fill="#FB7185" radius={[2, 2, 0, 0]} />
                <Bar dataKey="peVol" fill="#2DD4BF" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Implied Volatility (IV) Distribution" subtitle="Volatility smile / skew across strikes">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="strike" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  width={48}
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B101B',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                  formatter={(val: unknown, name: unknown) => [
                    val === null ? 'N/A' : `${Number(val).toFixed(2)}%`,
                    name === 'ceIv' ? 'Call IV' : 'Put IV',
                  ]}
                />
                <Legend formatter={(v) => (v === 'ceIv' ? 'Call IV %' : 'Put IV %')} />
                <Line
                  type="monotone"
                  dataKey="ceIv"
                  stroke="#F43F5E"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="peIv"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Row 3: LTP Distribution & Buildup Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Panel
          title="LTP Distribution Across Strikes"
          subtitle="Option premium decay profile for CE and PE"
          className="xl:col-span-7"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="strike" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} width={54} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B101B',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                  formatter={(val: unknown, name: unknown) => [
                    formatPrice(Number(val)),
                    name === 'ceLtp' ? 'Call LTP' : 'Put LTP',
                  ]}
                />
                <Legend formatter={(v) => (v === 'ceLtp' ? 'Call LTP' : 'Put LTP')} />
                <Area
                  type="monotone"
                  dataKey="ceLtp"
                  stroke="#F43F5E"
                  fill="#F43F5E"
                  fillOpacity={0.12}
                  connectNulls
                />
                <Area
                  type="monotone"
                  dataKey="peLtp"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.12}
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Buildup Classification Summary"
          subtitle="Derived strictly when both price change and OI change are present"
          className="xl:col-span-5"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 text-left font-medium">Classification</th>
                  <th className="py-2 text-right font-medium">CE Strikes</th>
                  <th className="py-2 text-right font-medium">PE Strikes</th>
                  <th className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {analytics.buildup_summary.map((b) => (
                  <tr key={b.type}>
                    <td className="py-2.5">
                      <BuildupText buildup={b.type} />
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-200">
                      {b.ce_count}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-200">
                      {b.pe_count}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-100">
                      {b.total_count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      {/* Strike-by-Strike Buildup Table */}
      <Panel
        title="Strike-Wise Buildup Matrix"
        subtitle="Price Change + Change in OI classification per strike"
        actions={
          <div className="flex items-center gap-1 bg-[#0B101B] p-1 rounded-md border border-slate-800">
            {(['ALL', 'CE', 'PE'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setBuildupFilter(tab)}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                  buildupFilter === tab
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        }
      >
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-[#0B101B] border-b border-slate-800">
              <tr className="text-slate-400">
                <th className="py-2 px-2 text-left font-medium">Strike</th>
                {(buildupFilter === 'ALL' || buildupFilter === 'CE') && (
                  <>
                    <th className="py-2 px-2 text-right font-medium">CE Chng</th>
                    <th className="py-2 px-2 text-right font-medium">CE OI Chng</th>
                    <th className="py-2 px-2 text-left font-medium">CE Buildup</th>
                  </>
                )}
                {(buildupFilter === 'ALL' || buildupFilter === 'PE') && (
                  <>
                    <th className="py-2 px-2 text-right font-medium">PE Chng</th>
                    <th className="py-2 px-2 text-right font-medium">PE OI Chng</th>
                    <th className="py-2 px-2 text-left font-medium">PE Buildup</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {analytics.strikes.map((row) => (
                <tr key={row.strike_price} className="hover:bg-slate-800/30">
                  <td className="py-2 px-2 font-semibold text-slate-100">
                    {formatStrike(row.strike_price)}
                  </td>
                  {(buildupFilter === 'ALL' || buildupFilter === 'CE') && (
                    <>
                      <td
                        className={`py-2 px-2 text-right ${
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
                        className={`py-2 px-2 text-right ${
                          (row.ce?.change_in_oi ?? 0) > 0
                            ? 'text-emerald-400'
                            : (row.ce?.change_in_oi ?? 0) < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(row.ce?.change_in_oi)}
                      </td>
                      <td className="py-2 px-2 font-sans">
                        {row.ce ? <BuildupText buildup={row.ce.buildup} /> : 'N/A'}
                      </td>
                    </>
                  )}
                  {(buildupFilter === 'ALL' || buildupFilter === 'PE') && (
                    <>
                      <td
                        className={`py-2 px-2 text-right ${
                          (row.pe?.price_change ?? 0) > 0
                            ? 'text-emerald-400'
                            : (row.pe?.price_change ?? 0) < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(row.pe?.price_change, 2)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${
                          (row.pe?.change_in_oi ?? 0) > 0
                            ? 'text-emerald-400'
                            : (row.pe?.change_in_oi ?? 0) < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSignedNumber(row.pe?.change_in_oi)}
                      </td>
                      <td className="py-2 px-2 font-sans">
                        {row.pe ? <BuildupText buildup={row.pe.buildup} /> : 'N/A'}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
