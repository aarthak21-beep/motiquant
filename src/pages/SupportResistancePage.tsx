import React from 'react';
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

interface SupportResistancePageProps {
  analytics: FullAnalyticsResponse | null;
  loading: boolean;
  onNavigate: (page: PageId) => void;
}

export function SupportResistancePage({
  analytics,
  loading,
  onNavigate,
}: SupportResistancePageProps) {
  if (loading) return <LoadingSkeleton />;
  if (!analytics || analytics.strikes.length === 0) {
    return (
      <EmptyDataState
        title="No Support & Resistance Data"
        description="Upload an EOD option chain CSV to identify Call OI resistance zones, Put OI support zones, concentration clusters, and significant OI additions."
        onUploadClick={() => onNavigate('upload')}
      />
    );
  }

  const maxResOi = Math.max(...analytics.resistance_levels.map((r) => r.oi), 1);
  const maxSupOi = Math.max(...analytics.support_levels.map((s) => s.oi), 1);

  return (
    <div className="space-y-5">
      {/* Resistance & Support Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title="Strong Call OI Resistance Levels (CE)"
          subtitle="Strikes with highest Call Open Interest concentration"
        >
          {analytics.resistance_levels.length === 0 ? (
            <p className="text-xs text-slate-500">N/A</p>
          ) : (
            <div className="space-y-3">
              {analytics.resistance_levels.map((lvl) => {
                const widthPct = Math.max(6, (lvl.oi / maxResOi) * 100);
                return (
                  <div key={lvl.strike_price} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-sm text-slate-100">
                          {formatStrike(lvl.strike_price)}
                        </span>
                        <span className="text-rose-400 font-medium">{lvl.strength} Resistance</span>
                      </div>
                      <div className="font-mono tabular-nums text-right">
                        <span className="text-slate-100 font-semibold">
                          {formatCompactOi(lvl.oi)}
                        </span>
                        <span className="text-slate-400 ml-2">
                          ({lvl.share_pct.toFixed(1)}% of CE OI)
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-[#0B101B] rounded overflow-hidden">
                      <div
                        className="h-full bg-rose-500/80 rounded"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Chng in OI: {formatSignedNumber(lvl.change_in_oi)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel
          title="Strong Put OI Support Levels (PE)"
          subtitle="Strikes with highest Put Open Interest concentration"
        >
          {analytics.support_levels.length === 0 ? (
            <p className="text-xs text-slate-500">N/A</p>
          ) : (
            <div className="space-y-3">
              {analytics.support_levels.map((lvl) => {
                const widthPct = Math.max(6, (lvl.oi / maxSupOi) * 100);
                return (
                  <div key={lvl.strike_price} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-sm text-slate-100">
                          {formatStrike(lvl.strike_price)}
                        </span>
                        <span className="text-emerald-400 font-medium">{lvl.strength} Support</span>
                      </div>
                      <div className="font-mono tabular-nums text-right">
                        <span className="text-slate-100 font-semibold">
                          {formatCompactOi(lvl.oi)}
                        </span>
                        <span className="text-slate-400 ml-2">
                          ({lvl.share_pct.toFixed(1)}% of PE OI)
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-[#0B101B] rounded overflow-hidden">
                      <div
                        className="h-full bg-emerald-500/80 rounded"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Chng in OI: {formatSignedNumber(lvl.change_in_oi)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      {/* OI Concentration Zones */}
      <Panel
        title="OI Concentration Zones (3-Strike Clusters)"
        subtitle="Contiguous strike bands holding the largest share of combined Call + Put OI"
      >
        {analytics.concentration_zones.length === 0 ? (
          <p className="text-xs text-slate-500">Insufficient strikes to compute concentration clusters.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {analytics.concentration_zones.map((z, idx) => (
              <div
                key={`${z.start_strike}-${z.end_strike}`}
                className="bg-[#0B101B] border border-slate-800 rounded-lg p-4 space-y-2"
              >
                <div className="text-xs text-slate-400">Zone {idx + 1}</div>
                <div className="text-base font-mono font-semibold text-amber-300">
                  {formatStrike(z.start_strike)} – {formatStrike(z.end_strike)}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-200">
                  Combined OI: {formatCompactOi(z.combined_oi)} ({z.share_pct.toFixed(1)}%)
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  CE: {formatCompactOi(z.ce_oi)} · PE: {formatCompactOi(z.pe_oi)}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {/* Significant Additions & Unwindings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title="Significant OI Additions"
          subtitle="Largest positive net Change in OI across CE & PE"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 text-left font-medium">Strike</th>
                  <th className="py-2 text-left font-medium">Side</th>
                  <th className="py-2 text-right font-medium">Chng in OI</th>
                  <th className="py-2 text-right font-medium">Total OI</th>
                  <th className="py-2 text-right font-medium">LTP</th>
                  <th className="py-2 text-left pl-3 font-medium">Buildup</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {analytics.significant_additions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-500 font-sans">
                      No positive OI additions found.
                    </td>
                  </tr>
                ) : (
                  analytics.significant_additions.map((item) => (
                    <tr key={`${item.side}-${item.strike_price}`}>
                      <td className="py-2 font-semibold text-slate-100">
                        {formatStrike(item.strike_price)}
                      </td>
                      <td
                        className={`py-2 font-semibold ${
                          item.side === 'CE' ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {item.side}
                      </td>
                      <td className="py-2 text-right text-emerald-400">
                        +{formatNumber(item.change_in_oi)}
                      </td>
                      <td className="py-2 text-right text-slate-300">{formatCompactOi(item.oi)}</td>
                      <td className="py-2 text-right text-slate-300">{formatPrice(item.ltp)}</td>
                      <td className="py-2 pl-3 font-sans">
                        <BuildupText buildup={item.buildup} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Significant OI Unwindings"
          subtitle="Largest negative net Change in OI across CE & PE"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 text-left font-medium">Strike</th>
                  <th className="py-2 text-left font-medium">Side</th>
                  <th className="py-2 text-right font-medium">Chng in OI</th>
                  <th className="py-2 text-right font-medium">Total OI</th>
                  <th className="py-2 text-right font-medium">LTP</th>
                  <th className="py-2 text-left pl-3 font-medium">Buildup</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {analytics.significant_unwindings.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-500 font-sans">
                      No negative OI unwindings found.
                    </td>
                  </tr>
                ) : (
                  analytics.significant_unwindings.map((item) => (
                    <tr key={`${item.side}-${item.strike_price}`}>
                      <td className="py-2 font-semibold text-slate-100">
                        {formatStrike(item.strike_price)}
                      </td>
                      <td
                        className={`py-2 font-semibold ${
                          item.side === 'CE' ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {item.side}
                      </td>
                      <td className="py-2 text-right text-rose-400">
                        {formatSignedNumber(item.change_in_oi)}
                      </td>
                      <td className="py-2 text-right text-slate-300">{formatCompactOi(item.oi)}</td>
                      <td className="py-2 text-right text-slate-300">{formatPrice(item.ltp)}</td>
                      <td className="py-2 pl-3 font-sans">
                        <BuildupText buildup={item.buildup} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
