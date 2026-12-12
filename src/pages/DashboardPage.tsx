import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet } from 'lucide-react';
import type { FullAnalyticsResponse } from '../types';
import {
  formatCompactOi,
  formatDateReadable,
  formatNumber,
  formatPcr,
  formatPrice,
  formatSignedNumber,
  formatStrike,
} from '../utils/formatters';
import { EmptyDataState, KpiCard, LoadingSkeleton, Panel } from '../components/SharedUi';
import type { PageId } from '../components/Layout';

interface DashboardPageProps {
  analytics: FullAnalyticsResponse | null;
  loading: boolean;
  hasAnyData: boolean;
  onNavigate: (page: PageId) => void;
}

export function DashboardPage({
  analytics,
  loading,
  hasAnyData,
  onNavigate,
}: DashboardPageProps) {
  if (loading) {
    return <LoadingSkeleton />;
  }

  if (!hasAnyData || !analytics || analytics.strikes.length === 0) {
    return (
      <EmptyDataState
        title="No EOD Option Chain Data Loaded"
        description="Upload an NSE-format or flat CSV option chain file to populate the SQLite analytics store, compute Max Pain, PCR, Support & Resistance levels, and inspect strike-wise Open Interest."
        onUploadClick={() => onNavigate('upload')}
      />
    );
  }

  const s = analytics.summary;

  const chartData = analytics.strikes.map((row) => ({
    strike: row.strike_price,
    ceOi: row.ce?.oi ?? 0,
    peOi: row.pe?.oi ?? 0,
    ceChng: row.ce?.change_in_oi ?? 0,
    peChng: row.pe?.change_in_oi ?? 0,
  }));

  const exportSummaryCsv = () => {
    const params = new URLSearchParams({
      tradeDate: s.trade_date,
      expiryDate: s.expiry_date,
      instrument: s.instrument,
      format: 'csv',
    });
    window.location.href = `/api/export/summary?${params.toString()}`;
  };

  const exportExcel = () => {
    const params = new URLSearchParams({
      tradeDate: s.trade_date,
      expiryDate: s.expiry_date,
      instrument: s.instrument,
      format: 'xls',
    });
    window.location.href = `/api/export/summary?${params.toString()}`;
  };

  const pcrTone =
    s.pcr_oi === null
      ? 'neutral'
      : s.pcr_oi >= 1.15
        ? 'positive'
        : s.pcr_oi <= 0.75
          ? 'negative'
          : 'neutral';

  return (
    <div className="space-y-5">
      {/* Context Summary Strip */}
      <div className="bg-[#0E1420] border border-slate-800/90 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div>
            <span className="text-slate-400">Instrument: </span>
            <span className="font-semibold text-slate-100">{s.instrument}</span>
          </div>
          <div>
            <span className="text-slate-400">Trade Date: </span>
            <span className="font-mono text-slate-100">{formatDateReadable(s.trade_date)}</span>
          </div>
          <div>
            <span className="text-slate-400">Expiry Date: </span>
            <span className="font-mono text-slate-100">{formatDateReadable(s.expiry_date)}</span>
          </div>
          <div>
            <span className="text-slate-400">Spot Price: </span>
            <span className="font-mono font-semibold text-slate-100">
              {s.spot_price !== null ? formatPrice(s.spot_price) : 'N/A'}
            </span>
          </div>
          <div>
            <span className="text-slate-400">ATM Strike: </span>
            <span className="font-mono text-amber-400">
              {s.atm_strike !== null ? formatStrike(s.atm_strike) : 'N/A'}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Strikes: </span>
            <span className="font-mono text-slate-200">{s.strike_count}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportSummaryCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-700/80 bg-[#0B101B] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            <span>Summary CSV</span>
          </button>
          <button
            type="button"
            onClick={exportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-700/80 bg-[#0B101B] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Excel Workbook</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiCard
          label="Total Call OI"
          value={formatCompactOi(s.total_ce_oi)}
          subvalue={
            s.total_ce_oi_change !== null
              ? `Chng: ${formatSignedNumber(s.total_ce_oi_change)}`
              : 'Chng: N/A'
          }
          tone={
            s.total_ce_oi_change === null
              ? 'neutral'
              : s.total_ce_oi_change >= 0
                ? 'negative'
                : 'positive'
          }
        />
        <KpiCard
          label="Total Put OI"
          value={formatCompactOi(s.total_pe_oi)}
          subvalue={
            s.total_pe_oi_change !== null
              ? `Chng: ${formatSignedNumber(s.total_pe_oi_change)}`
              : 'Chng: N/A'
          }
          tone={
            s.total_pe_oi_change === null
              ? 'neutral'
              : s.total_pe_oi_change >= 0
                ? 'positive'
                : 'negative'
          }
        />
        <KpiCard
          label="Total Call Volume"
          value={formatCompactOi(s.total_ce_volume)}
          subvalue={s.total_ce_volume !== null ? formatNumber(s.total_ce_volume) : 'N/A'}
        />
        <KpiCard
          label="Total Put Volume"
          value={formatCompactOi(s.total_pe_volume)}
          subvalue={s.total_pe_volume !== null ? formatNumber(s.total_pe_volume) : 'N/A'}
        />
        <KpiCard
          label="Put Call Ratio (PCR)"
          value={formatPcr(s.pcr_oi)}
          subvalue={`Vol PCR: ${formatPcr(s.pcr_volume)}`}
          tone={pcrTone}
        />

        <KpiCard
          label="Max Pain Strike"
          value={formatStrike(s.max_pain)}
          subvalue={
            s.max_pain !== null && s.spot_price !== null
              ? `Diff vs Spot: ${formatSignedNumber(s.max_pain - s.spot_price, 1)}`
              : 'Spot: N/A'
          }
          tone="accent"
        />
        <KpiCard
          label="Highest Call OI Strike"
          value={formatStrike(s.highest_ce_oi_strike)}
          subvalue={`OI: ${formatCompactOi(s.highest_ce_oi)}`}
          tone="negative"
        />
        <KpiCard
          label="Highest Put OI Strike"
          value={formatStrike(s.highest_pe_oi_strike)}
          subvalue={`OI: ${formatCompactOi(s.highest_pe_oi)}`}
          tone="positive"
        />
        <KpiCard
          label="Highest Call OI Addition"
          value={formatStrike(s.highest_ce_oi_add_strike)}
          subvalue={
            s.highest_ce_oi_add !== null
              ? `+${formatCompactOi(s.highest_ce_oi_add)}`
              : 'N/A'
          }
          tone="negative"
        />
        <KpiCard
          label="Highest Put OI Addition"
          value={formatStrike(s.highest_pe_oi_add_strike)}
          subvalue={
            s.highest_pe_oi_add !== null
              ? `+${formatCompactOi(s.highest_pe_oi_add)}`
              : 'N/A'
          }
          tone="positive"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel
          title="Call vs Put Open Interest by Strike"
          subtitle="Total outstanding CE (resistance) vs PE (support) contracts"
          actions={
            <button
              type="button"
              onClick={() => onNavigate('oi-analysis')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap"
            >
              Full OI Analysis
            </button>
          }
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="strike"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={{ stroke: '#1E293B' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactOi(Number(v))}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B101B',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    formatNumber(Number(value)),
                    name === 'ceOi' ? 'Call OI' : 'Put OI',
                  ]}
                  labelFormatter={(label) => `Strike: ${label}`}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px' }}
                  formatter={(v) => (v === 'ceOi' ? 'Call OI (CE)' : 'Put OI (PE)')}
                />
                {s.atm_strike !== null && (
                  <ReferenceLine
                    x={s.atm_strike}
                    stroke="#F59E0B"
                    strokeDasharray="4 4"
                    label={{ value: 'ATM', fill: '#F59E0B', fontSize: 10, position: 'top' }}
                  />
                )}
                <Bar dataKey="ceOi" fill="#EF4444" radius={[2, 2, 0, 0]} />
                <Bar dataKey="peOi" fill="#10B981" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Change in Open Interest (CE vs PE)"
          subtitle="Intraday EOD net additions and unwindings across strikes"
          actions={
            <button
              type="button"
              onClick={() => onNavigate('option-chain')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap"
            >
              Open Chain
            </button>
          }
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="strike"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={{ stroke: '#1E293B' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactOi(Number(v))}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B101B',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    formatSignedNumber(Number(value)),
                    name === 'ceChng' ? 'Call OI Chng' : 'Put OI Chng',
                  ]}
                  labelFormatter={(label) => `Strike: ${label}`}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px' }}
                  formatter={(v) => (v === 'ceChng' ? 'Call OI Chng' : 'Put OI Chng')}
                />
                <ReferenceLine y={0} stroke="#475569" />
                <Bar dataKey="ceChng" fill="#F87171" radius={[2, 2, 0, 0]} />
                <Bar dataKey="peChng" fill="#34D399" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Bottom Analytical Summary Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title="Key OI Resistance & Support Levels"
          subtitle="Top strikes ranked by outstanding Call and Put Open Interest"
          actions={
            <button
              type="button"
              onClick={() => onNavigate('support-resistance')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap"
            >
              Details
            </button>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold text-rose-400 pb-2 border-b border-slate-800">
                Call OI Resistance (CE)
              </div>
              <div className="divide-y divide-slate-800/70">
                {analytics.resistance_levels.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">N/A</p>
                ) : (
                  analytics.resistance_levels.slice(0, 4).map((lvl) => (
                    <div
                      key={lvl.strike_price}
                      className="py-2 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-100">
                          {formatStrike(lvl.strike_price)}
                        </span>
                        <span className="text-slate-500 ml-2">{lvl.strength}</span>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <span className="text-slate-200">{formatCompactOi(lvl.oi)}</span>
                        <span className="text-slate-400 ml-1.5">
                          ({lvl.share_pct.toFixed(1)}%)
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-emerald-400 pb-2 border-b border-slate-800">
                Put OI Support (PE)
              </div>
              <div className="divide-y divide-slate-800/70">
                {analytics.support_levels.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">N/A</p>
                ) : (
                  analytics.support_levels.slice(0, 4).map((lvl) => (
                    <div
                      key={lvl.strike_price}
                      className="py-2 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-100">
                          {formatStrike(lvl.strike_price)}
                        </span>
                        <span className="text-slate-500 ml-2">{lvl.strength}</span>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <span className="text-slate-200">{formatCompactOi(lvl.oi)}</span>
                        <span className="text-slate-400 ml-1.5">
                          ({lvl.share_pct.toFixed(1)}%)
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Panel>

        <Panel
          title="Max Pain Payoff Curve"
          subtitle="Combined CE + PE writer settlement payout across strikes"
          actions={
            <button
              type="button"
              onClick={() => onNavigate('max-pain')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap"
            >
              Max Pain View
            </button>
          }
        >
          <div className="h-52 w-full">
            {analytics.max_pain_curve.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Insufficient OI data to compute Max Pain curve.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.max_pain_curve}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis
                    dataKey="strike"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={{ stroke: '#1E293B' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactOi(Number(v))}
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B101B',
                      border: '1px solid #334155',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [formatCompactOi(Number(value)), 'Total Payout']}
                    labelFormatter={(label) => `Expiry Settlement: ${label}`}
                  />
                  <Bar dataKey="total_payout" radius={[2, 2, 0, 0]}>
                    {analytics.max_pain_curve.map((entry) => (
                      <Cell
                        key={entry.strike}
                        fill={entry.strike === s.max_pain ? '#F59E0B' : '#3B82F6'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
