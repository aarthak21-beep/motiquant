import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FullAnalyticsResponse, HistoricalTrendPoint } from '../types';
import {
  formatCompactOi,
  formatDateReadable,
  formatPrice,
  formatSignedNumber,
  formatStrike,
} from '../utils/formatters';
import { EmptyDataState, KpiCard, LoadingSkeleton, Panel } from '../components/SharedUi';
import type { PageId } from '../components/Layout';

interface MaxPainPageProps {
  analytics: FullAnalyticsResponse | null;
  trend: HistoricalTrendPoint[];
  loading: boolean;
  onNavigate: (page: PageId) => void;
}

export function MaxPainPage({
  analytics,
  trend,
  loading,
  onNavigate,
}: MaxPainPageProps) {
  if (loading) return <LoadingSkeleton />;
  if (!analytics || analytics.strikes.length === 0) {
    return (
      <EmptyDataState
        title="No Max Pain Data Available"
        description="Upload an EOD option chain CSV to calculate expiry writer payouts and Max Pain strike."
        onUploadClick={() => onNavigate('upload')}
      />
    );
  }

  const s = analytics.summary;
  const minPoint = analytics.max_pain_curve.find((p) => p.strike === s.max_pain);

  const trendData = trend.map((t) => ({
    label: formatDateReadable(t.trade_date),
    max_pain: t.max_pain,
    spot_price: t.spot_price,
  }));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="Calculated Max Pain"
          value={formatStrike(s.max_pain)}
          subvalue={`Expiry: ${formatDateReadable(s.expiry_date)}`}
          tone="accent"
        />
        <KpiCard
          label="Underlying Spot Price"
          value={s.spot_price !== null ? formatPrice(s.spot_price) : 'N/A'}
          subvalue={
            s.spot_price !== null && s.max_pain !== null
              ? `Max Pain - Spot: ${formatSignedNumber(s.max_pain - s.spot_price, 2)}`
              : 'Spot unavailable'
          }
        />
        <KpiCard
          label="Minimum Combined Payout"
          value={minPoint ? formatCompactOi(minPoint.total_payout) : 'N/A'}
          subvalue="At Max Pain settlement"
        />
        <KpiCard
          label="Strikes Evaluated"
          value={String(analytics.max_pain_curve.length)}
          subvalue={`Trade Date: ${formatDateReadable(s.trade_date)}`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel
          title="Expiry Settlement Payout Curve (CE + PE Writers)"
          subtitle="Strike with lowest total writer liability is highlighted in amber"
        >
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.max_pain_curve}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="strike" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => formatCompactOi(Number(v))}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  width={66}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B101B',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                  formatter={(val: unknown, name: unknown) => [
                    formatCompactOi(Number(val)),
                    name === 'ce_payout'
                      ? 'CE Writer Payout'
                      : name === 'pe_payout'
                        ? 'PE Writer Payout'
                        : 'Total Combined Payout',
                  ]}
                  labelFormatter={(l) => `Candidate Expiry Strike: ${l}`}
                />
                <Bar dataKey="total_payout" name="Total Payout" radius={[2, 2, 0, 0]}>
                  {analytics.max_pain_curve.map((entry) => (
                    <Cell
                      key={entry.strike}
                      fill={entry.strike === s.max_pain ? '#F59E0B' : '#3B82F6'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Max Pain vs Spot Historical Trend"
          subtitle={`Historical progression across uploaded dates for expiry ${formatDateReadable(
            s.expiry_date
          )}`}
        >
          <div className="h-80 w-full">
            {trendData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Upload multiple dates for this expiry to view Max Pain trend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <YAxis
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    width={62}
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
                    type="monotone"
                    dataKey="max_pain"
                    name="Max Pain"
                    stroke="#F59E0B"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="spot_price"
                    name="Spot Price"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>

      {/* Assumptions & Formula */}
      <Panel
        title="Max Pain Calculation Formula & Assumptions"
        subtitle="Transparent breakdown of expiry payoff model"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs text-slate-300 leading-relaxed">
          <div className="space-y-2">
            <p className="font-semibold text-slate-100">Mathematical Definition</p>
            <p className="text-slate-400">
              For each candidate settlement strike <span className="font-mono text-slate-200">K</span> in the uploaded option chain:
            </p>
            <div className="bg-[#0B101B] border border-slate-800 rounded p-3 font-mono text-[11px] text-slate-200 space-y-1">
              <div>Call Writer Payout(K) = SUM over S &lt; K of (K - S) × CE_OI(S)</div>
              <div>Put Writer Payout(K)  = SUM over S &gt; K of (S - K) × PE_OI(S)</div>
              <div>Total Payout(K)       = Call Writer Payout(K) + Put Writer Payout(K)</div>
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-slate-100">Assumptions & Limitations</p>
            <ul className="list-disc pl-4 space-y-1 text-slate-400">
              <li>Evaluated strictly across strikes available in the selected trade date and expiry CSV.</li>
              <li>Treats all open interest symmetrically as net option writer exposure (ignores premiums collected and futures/hedged legs).</li>
              <li>Missing OI values are treated as zero exposure; never extrapolated or invented.</li>
              <li>Max Pain is a descriptive structural metric of current OI distribution, not a guaranteed expiry settlement target.</li>
            </ul>
          </div>
        </div>
      </Panel>

      {/* Strike-by-strike Payout Table */}
      <Panel title="Strike-by-Strike Payoff Table">
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-[#0B101B] border-b border-slate-800">
              <tr className="text-slate-400">
                <th className="py-2 px-3 text-left font-medium">Candidate Strike</th>
                <th className="py-2 px-3 text-right font-medium">CE Writer Payout</th>
                <th className="py-2 px-3 text-right font-medium">PE Writer Payout</th>
                <th className="py-2 px-3 text-right font-medium">Combined Payout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {analytics.max_pain_curve.map((pt) => {
                const isMin = pt.strike === s.max_pain;
                return (
                  <tr
                    key={pt.strike}
                    className={isMin ? 'bg-amber-500/15 text-amber-200' : 'hover:bg-slate-800/30'}
                  >
                    <td className="py-2 px-3 font-semibold">
                      {formatStrike(pt.strike)} {isMin ? ' (Max Pain)' : ''}
                    </td>
                    <td className="py-2 px-3 text-right">{formatCompactOi(pt.ce_payout)}</td>
                    <td className="py-2 px-3 text-right">{formatCompactOi(pt.pe_payout)}</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {formatCompactOi(pt.total_payout)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
