import React from 'react';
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
import type { FullAnalyticsResponse, HistoricalTrendPoint } from '../types';
import {
  formatCompactOi,
  formatDateReadable,
  formatPcr,
  formatStrike,
} from '../utils/formatters';
import { EmptyDataState, KpiCard, LoadingSkeleton, Panel } from '../components/SharedUi';
import type { PageId } from '../components/Layout';

interface PcrAnalysisPageProps {
  analytics: FullAnalyticsResponse | null;
  trend: HistoricalTrendPoint[];
  loading: boolean;
  onNavigate: (page: PageId) => void;
}

export function PcrAnalysisPage({
  analytics,
  trend,
  loading,
  onNavigate,
}: PcrAnalysisPageProps) {
  if (loading) return <LoadingSkeleton />;
  if (!analytics || analytics.strikes.length === 0) {
    return (
      <EmptyDataState
        title="No PCR Data Available"
        description="Upload an EOD option chain CSV to analyze Open Interest PCR, Volume PCR, and historical PCR trends."
        onUploadClick={() => onNavigate('upload')}
      />
    );
  }

  const s = analytics.summary;

  const strikePcrData = analytics.strikes
    .filter((r) => r.strike_pcr !== null)
    .map((r) => ({
      strike: r.strike_price,
      pcr: Number(r.strike_pcr!.toFixed(2)),
      ceOi: r.ce?.oi ?? 0,
      peOi: r.pe?.oi ?? 0,
    }));

  const pcrTrendData = trend.map((t) => ({
    trade_date: t.trade_date,
    label: formatDateReadable(t.trade_date),
    pcr_oi: t.pcr_oi !== null ? Number(t.pcr_oi.toFixed(3)) : null,
    pcr_volume: t.pcr_volume !== null ? Number(t.pcr_volume.toFixed(3)) : null,
  }));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="Open Interest PCR"
          value={formatPcr(s.pcr_oi)}
          subvalue="Total Put OI / Total Call OI"
          tone={
            s.pcr_oi === null
              ? 'neutral'
              : s.pcr_oi >= 1.15
                ? 'positive'
                : s.pcr_oi <= 0.75
                  ? 'negative'
                  : 'neutral'
          }
        />
        <KpiCard
          label="Volume PCR"
          value={formatPcr(s.pcr_volume)}
          subvalue="Total Put Vol / Total Call Vol"
        />
        <KpiCard
          label="Total Put OI vs Call OI"
          value={`${formatCompactOi(s.total_pe_oi)} / ${formatCompactOi(s.total_ce_oi)}`}
          subvalue={`Exp: ${formatDateReadable(s.expiry_date)}`}
        />
        <KpiCard
          label="Total Put Vol vs Call Vol"
          value={`${formatCompactOi(s.total_pe_volume)} / ${formatCompactOi(s.total_ce_volume)}`}
          subvalue={`Date: ${formatDateReadable(s.trade_date)}`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel
          title="Historical PCR Trend"
          subtitle={`Tracked across trading dates for expiry ${formatDateReadable(s.expiry_date)}`}
        >
          <div className="h-72 w-full">
            {pcrTrendData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Upload multiple trading dates for this expiry to view the historical PCR trend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={pcrTrendData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} width={46} domain={['auto', 'auto']} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B101B',
                      border: '1px solid #334155',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend />
                  <ReferenceLine y={1} stroke="#475569" strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="pcr_oi"
                    name="OI PCR"
                    stroke="#10B981"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="pcr_volume"
                    name="Volume PCR"
                    stroke="#3B82F6"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>

        <Panel
          title="Strike-Wise Put/Call OI Ratio"
          subtitle="Put OI divided by Call OI at each strike (capped only in visual scale if extreme)"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={strikePcrData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="strike" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} width={46} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B101B',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                  formatter={(val: unknown) => [Number(val).toFixed(2), 'Strike PCR']}
                  labelFormatter={(l) => `Strike: ${formatStrike(Number(l))}`}
                />
                <ReferenceLine y={1} stroke="#F59E0B" strokeDasharray="4 4" />
                <Bar dataKey="pcr" name="Strike PCR" fill="#3B82F6" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel
        title="PCR Methodology & Reading Notes"
        subtitle="Analytical reference only — not a directional guarantee"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-300 leading-relaxed">
          <div>
            <p className="font-semibold text-slate-100 mb-1">Formula</p>
            <p className="font-mono text-slate-300 bg-[#0B101B] border border-slate-800 rounded px-3 py-2">
              OI PCR = Total Put OI / Total Call OI &nbsp;|&nbsp; Volume PCR = Total Put Volume / Total Call Volume
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-100 mb-1">Analytical Context</p>
            <p className="text-slate-400">
              Values above 1.0 indicate higher aggregate Put Open Interest relative to Call Open Interest for the selected expiry. Extreme readings can reflect either heavy Put writing or protective hedging and should always be evaluated alongside spot price and OI changes.
            </p>
          </div>
        </div>
      </Panel>
    </div>
  );
}
