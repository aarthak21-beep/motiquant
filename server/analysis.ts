import type { DatabaseSync } from 'node:sqlite';
import type {
  BuildupBucket,
  BuildupType,
  ConcentrationZone,
  FullAnalyticsResponse,
  HistoricalComparisonResponse,
  HistoricalTrendPoint,
  MarketSummary,
  MaxPainPoint,
  OptionLegData,
  OptionType,
  PairedStrikeRow,
  SignificantOiAddition,
  StrikeMovementRow,
  SupportResistanceLevel,
} from '../src/types.ts';

interface RawOptionRow {
  trade_date: string;
  expiry_date: string;
  instrument: string;
  option_type: OptionType;
  strike_price: number;
  oi: number | null;
  change_in_oi: number | null;
  volume: number | null;
  iv: number | null;
  ltp: number | null;
  price_change: number | null;
  bid_qty: number | null;
  bid_price: number | null;
  ask_price: number | null;
  ask_qty: number | null;
}

export function classifyBuildup(
  priceChange: number | null,
  changeInOi: number | null
): BuildupType {
  if (priceChange === null || changeInOi === null) {
    return 'Insufficient Data';
  }
  if (priceChange > 0 && changeInOi > 0) return 'Long Buildup';
  if (priceChange < 0 && changeInOi > 0) return 'Short Buildup';
  if (priceChange > 0 && changeInOi < 0) return 'Short Covering';
  if (priceChange < 0 && changeInOi < 0) return 'Long Unwinding';
  return 'Neutral';
}

function getSpotPrice(
  db: DatabaseSync,
  tradeDate: string,
  expiryDate: string,
  instrument: string
): number | null {
  const row = db
    .prepare(
      `SELECT spot_price FROM trading_days
       WHERE trade_date = ? AND expiry_date = ? AND instrument = ?`
    )
    .get(tradeDate, expiryDate, instrument) as { spot_price: number | null } | undefined;
  return row?.spot_price ?? null;
}

function findAtmStrike(strikes: number[], spotPrice: number | null): number | null {
  if (spotPrice === null || strikes.length === 0) return null;
  let best = strikes[0];
  let bestDiff = Math.abs(strikes[0] - spotPrice);
  for (let i = 1; i < strikes.length; i++) {
    const diff = Math.abs(strikes[i] - spotPrice);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = strikes[i];
    }
  }
  return best;
}

export function buildPairedStrikes(
  rawRows: RawOptionRow[],
  spotPrice: number | null
): { paired: PairedStrikeRow[]; atmStrike: number | null } {
  const strikeMap = new Map<number, { ce: RawOptionRow | null; pe: RawOptionRow | null }>();
  for (const row of rawRows) {
    const entry = strikeMap.get(row.strike_price) ?? { ce: null, pe: null };
    if (row.option_type === 'CE') entry.ce = row;
    else entry.pe = row;
    strikeMap.set(row.strike_price, entry);
  }

  const sortedStrikes = Array.from(strikeMap.keys()).sort((a, b) => a - b);
  const atmStrike = findAtmStrike(sortedStrikes, spotPrice);

  const toLeg = (row: RawOptionRow | null, side: OptionType): OptionLegData | null => {
    if (!row) return null;
    const isItm =
      spotPrice === null
        ? null
        : side === 'CE'
          ? row.strike_price < spotPrice
          : row.strike_price > spotPrice;
    return {
      oi: row.oi,
      change_in_oi: row.change_in_oi,
      volume: row.volume,
      iv: row.iv,
      ltp: row.ltp,
      price_change: row.price_change,
      bid_qty: row.bid_qty,
      bid_price: row.bid_price,
      ask_price: row.ask_price,
      ask_qty: row.ask_qty,
      buildup: classifyBuildup(row.price_change, row.change_in_oi),
      is_itm: isItm,
    };
  };

  const paired: PairedStrikeRow[] = sortedStrikes.map((strike) => {
    const entry = strikeMap.get(strike)!;
    const ce = toLeg(entry.ce, 'CE');
    const pe = toLeg(entry.pe, 'PE');
    const ceOi = ce?.oi ?? 0;
    const peOi = pe?.oi ?? 0;
    const strikePcr =
      ce?.oi !== null && ce?.oi !== undefined && ce.oi > 0 && pe?.oi !== null && pe?.oi !== undefined
        ? pe.oi / ce.oi
        : null;
    return {
      strike_price: strike,
      ce,
      pe,
      total_oi: ceOi + peOi,
      strike_pcr: strikePcr,
      is_atm: atmStrike !== null && strike === atmStrike,
    };
  });

  return { paired, atmStrike };
}

export function calculateMaxPainCurve(paired: PairedStrikeRow[]): {
  curve: MaxPainPoint[];
  maxPainStrike: number | null;
} {
  const hasAnyOi = paired.some(
    (r) => (r.ce?.oi !== null && r.ce?.oi !== undefined && r.ce.oi > 0) ||
           (r.pe?.oi !== null && r.pe?.oi !== undefined && r.pe.oi > 0)
  );
  if (!hasAnyOi || paired.length === 0) {
    return { curve: [], maxPainStrike: null };
  }

  const curve: MaxPainPoint[] = [];
  let minPayout = Infinity;
  let maxPainStrike: number | null = null;

  for (const candidate of paired) {
    const k = candidate.strike_price;
    let cePayout = 0;
    let pePayout = 0;

    for (const row of paired) {
      if (row.strike_price < k && row.ce?.oi && row.ce.oi > 0) {
        cePayout += (k - row.strike_price) * row.ce.oi;
      }
      if (row.strike_price > k && row.pe?.oi && row.pe.oi > 0) {
        pePayout += (row.strike_price - k) * row.pe.oi;
      }
    }

    const totalPayout = cePayout + pePayout;
    curve.push({
      strike: k,
      ce_payout: cePayout,
      pe_payout: pePayout,
      total_payout: totalPayout,
    });

    if (totalPayout < minPayout) {
      minPayout = totalPayout;
      maxPainStrike = k;
    }
  }

  return { curve, maxPainStrike };
}

function sumNullable(values: Array<number | null | undefined>): number | null {
  let hasValue = false;
  let total = 0;
  for (const v of values) {
    if (v !== null && v !== undefined && Number.isFinite(v)) {
      hasValue = true;
      total += v;
    }
  }
  return hasValue ? total : null;
}

export function computeSummaryFromPaired(
  tradeDate: string,
  expiryDate: string,
  instrument: string,
  spotPrice: number | null,
  paired: PairedStrikeRow[],
  atmStrike: number | null,
  maxPainStrike: number | null
): MarketSummary {
  const totalCeOi = sumNullable(paired.map((r) => r.ce?.oi));
  const totalPeOi = sumNullable(paired.map((r) => r.pe?.oi));
  const totalCeOiChange = sumNullable(paired.map((r) => r.ce?.change_in_oi));
  const totalPeOiChange = sumNullable(paired.map((r) => r.pe?.change_in_oi));
  const totalCeVolume = sumNullable(paired.map((r) => r.ce?.volume));
  const totalPeVolume = sumNullable(paired.map((r) => r.pe?.volume));

  const pcrOi =
    totalCeOi !== null && totalCeOi > 0 && totalPeOi !== null
      ? totalPeOi / totalCeOi
      : null;
  const pcrVolume =
    totalCeVolume !== null && totalCeVolume > 0 && totalPeVolume !== null
      ? totalPeVolume / totalCeVolume
      : null;

  let highestCeOi: number | null = null;
  let highestCeOiStrike: number | null = null;
  let highestPeOi: number | null = null;
  let highestPeOiStrike: number | null = null;

  let highestCeOiAdd: number | null = null;
  let highestCeOiAddStrike: number | null = null;
  let highestPeOiAdd: number | null = null;
  let highestPeOiAddStrike: number | null = null;

  for (const row of paired) {
    const ceOi = row.ce?.oi;
    if (ceOi !== null && ceOi !== undefined && (highestCeOi === null || ceOi > highestCeOi)) {
      highestCeOi = ceOi;
      highestCeOiStrike = row.strike_price;
    }
    const peOi = row.pe?.oi;
    if (peOi !== null && peOi !== undefined && (highestPeOi === null || peOi > highestPeOi)) {
      highestPeOi = peOi;
      highestPeOiStrike = row.strike_price;
    }
    const ceAdd = row.ce?.change_in_oi;
    if (
      ceAdd !== null &&
      ceAdd !== undefined &&
      ceAdd > 0 &&
      (highestCeOiAdd === null || ceAdd > highestCeOiAdd)
    ) {
      highestCeOiAdd = ceAdd;
      highestCeOiAddStrike = row.strike_price;
    }
    const peAdd = row.pe?.change_in_oi;
    if (
      peAdd !== null &&
      peAdd !== undefined &&
      peAdd > 0 &&
      (highestPeOiAdd === null || peAdd > highestPeOiAdd)
    ) {
      highestPeOiAdd = peAdd;
      highestPeOiAddStrike = row.strike_price;
    }
  }

  return {
    trade_date: tradeDate,
    expiry_date: expiryDate,
    instrument,
    spot_price: spotPrice,
    total_ce_oi: totalCeOi,
    total_pe_oi: totalPeOi,
    total_ce_oi_change: totalCeOiChange,
    total_pe_oi_change: totalPeOiChange,
    total_ce_volume: totalCeVolume,
    total_pe_volume: totalPeVolume,
    pcr_oi: pcrOi,
    pcr_volume: pcrVolume,
    max_pain: maxPainStrike,
    highest_ce_oi_strike: highestCeOiStrike,
    highest_ce_oi: highestCeOi,
    highest_pe_oi_strike: highestPeOiStrike,
    highest_pe_oi: highestPeOi,
    highest_ce_oi_add_strike: highestCeOiAddStrike,
    highest_ce_oi_add: highestCeOiAdd,
    highest_pe_oi_add_strike: highestPeOiAddStrike,
    highest_pe_oi_add: highestPeOiAdd,
    atm_strike: atmStrike,
    strike_count: paired.length,
    calculated_at: new Date().toISOString(),
  };
}

export function recalculateMarketSummary(
  db: DatabaseSync,
  tradeDate: string,
  expiryDate: string,
  instrument: string
): MarketSummary {
  const rawRows = db
    .prepare(
      `SELECT * FROM option_chain
       WHERE trade_date = ? AND expiry_date = ? AND instrument = ?
       ORDER BY strike_price ASC`
    )
    .all(tradeDate, expiryDate, instrument) as unknown as RawOptionRow[];

  const spotPrice = getSpotPrice(db, tradeDate, expiryDate, instrument);
  const { paired, atmStrike } = buildPairedStrikes(rawRows, spotPrice);
  const { maxPainStrike } = calculateMaxPainCurve(paired);
  const summary = computeSummaryFromPaired(
    tradeDate,
    expiryDate,
    instrument,
    spotPrice,
    paired,
    atmStrike,
    maxPainStrike
  );

  db.prepare(
    `INSERT INTO market_summary (
       trade_date, expiry_date, instrument, spot_price,
       total_ce_oi, total_pe_oi, total_ce_oi_change, total_pe_oi_change,
       total_ce_volume, total_pe_volume, pcr_oi, pcr_volume, max_pain,
       highest_ce_oi_strike, highest_ce_oi, highest_pe_oi_strike, highest_pe_oi,
       highest_ce_oi_add_strike, highest_ce_oi_add, highest_pe_oi_add_strike, highest_pe_oi_add,
       calculated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(trade_date, expiry_date, instrument) DO UPDATE SET
       spot_price = excluded.spot_price,
       total_ce_oi = excluded.total_ce_oi,
       total_pe_oi = excluded.total_pe_oi,
       total_ce_oi_change = excluded.total_ce_oi_change,
       total_pe_oi_change = excluded.total_pe_oi_change,
       total_ce_volume = excluded.total_ce_volume,
       total_pe_volume = excluded.total_pe_volume,
       pcr_oi = excluded.pcr_oi,
       pcr_volume = excluded.pcr_volume,
       max_pain = excluded.max_pain,
       highest_ce_oi_strike = excluded.highest_ce_oi_strike,
       highest_ce_oi = excluded.highest_ce_oi,
       highest_pe_oi_strike = excluded.highest_pe_oi_strike,
       highest_pe_oi = excluded.highest_pe_oi,
       highest_ce_oi_add_strike = excluded.highest_ce_oi_add_strike,
       highest_ce_oi_add = excluded.highest_ce_oi_add,
       highest_pe_oi_add_strike = excluded.highest_pe_oi_add_strike,
       highest_pe_oi_add = excluded.highest_pe_oi_add,
       calculated_at = datetime('now')`
  ).run(
    summary.trade_date,
    summary.expiry_date,
    summary.instrument,
    summary.spot_price,
    summary.total_ce_oi,
    summary.total_pe_oi,
    summary.total_ce_oi_change,
    summary.total_pe_oi_change,
    summary.total_ce_volume,
    summary.total_pe_volume,
    summary.pcr_oi,
    summary.pcr_volume,
    summary.max_pain,
    summary.highest_ce_oi_strike,
    summary.highest_ce_oi,
    summary.highest_pe_oi_strike,
    summary.highest_pe_oi,
    summary.highest_ce_oi_add_strike,
    summary.highest_ce_oi_add,
    summary.highest_pe_oi_add_strike,
    summary.highest_pe_oi_add
  );

  return summary;
}

export function buildSupportResistance(
  paired: PairedStrikeRow[],
  totalCeOi: number | null,
  totalPeOi: number | null
): {
  supportLevels: SupportResistanceLevel[];
  resistanceLevels: SupportResistanceLevel[];
  concentrationZones: ConcentrationZone[];
  significantAdditions: SignificantOiAddition[];
  significantUnwindings: SignificantOiAddition[];
} {
  const ceEntries = paired
    .filter((r) => r.ce?.oi !== null && r.ce?.oi !== undefined && r.ce.oi > 0)
    .map((r) => ({
      strike_price: r.strike_price,
      side: 'CE' as OptionType,
      oi: r.ce!.oi!,
      change_in_oi: r.ce!.change_in_oi,
      share_pct: totalCeOi && totalCeOi > 0 ? (r.ce!.oi! / totalCeOi) * 100 : 0,
    }))
    .sort((a, b) => b.oi - a.oi)
    .slice(0, 5)
    .map((item, idx) => ({
      ...item,
      strength: (idx === 0 ? 'Primary' : idx <= 2 ? 'Secondary' : 'Moderate') as
        | 'Primary'
        | 'Secondary'
        | 'Moderate',
    }));

  const peEntries = paired
    .filter((r) => r.pe?.oi !== null && r.pe?.oi !== undefined && r.pe.oi > 0)
    .map((r) => ({
      strike_price: r.strike_price,
      side: 'PE' as OptionType,
      oi: r.pe!.oi!,
      change_in_oi: r.pe!.change_in_oi,
      share_pct: totalPeOi && totalPeOi > 0 ? (r.pe!.oi! / totalPeOi) * 100 : 0,
    }))
    .sort((a, b) => b.oi - a.oi)
    .slice(0, 5)
    .map((item, idx) => ({
      ...item,
      strength: (idx === 0 ? 'Primary' : idx <= 2 ? 'Secondary' : 'Moderate') as
        | 'Primary'
        | 'Secondary'
        | 'Moderate',
    }));

  const totalCombinedOi = (totalCeOi ?? 0) + (totalPeOi ?? 0);
  const zones: ConcentrationZone[] = [];
  if (paired.length >= 3 && totalCombinedOi > 0) {
    const windowSize = 3;
    const candidates: ConcentrationZone[] = [];
    for (let i = 0; i <= paired.length - windowSize; i++) {
      const slice = paired.slice(i, i + windowSize);
      const ceOi = slice.reduce((acc, r) => acc + (r.ce?.oi ?? 0), 0);
      const peOi = slice.reduce((acc, r) => acc + (r.pe?.oi ?? 0), 0);
      const combinedOi = ceOi + peOi;
      if (combinedOi > 0) {
        candidates.push({
          start_strike: slice[0].strike_price,
          end_strike: slice[slice.length - 1].strike_price,
          combined_oi: combinedOi,
          ce_oi: ceOi,
          pe_oi: peOi,
          share_pct: (combinedOi / totalCombinedOi) * 100,
        });
      }
    }
    candidates.sort((a, b) => b.combined_oi - a.combined_oi);
    for (const c of candidates) {
      const overlaps = zones.some(
        (z) => !(c.end_strike < z.start_strike || c.start_strike > z.end_strike)
      );
      if (!overlaps) {
        zones.push(c);
      }
      if (zones.length >= 3) break;
    }
  }

  const allChanges: SignificantOiAddition[] = [];
  for (const r of paired) {
    if (r.ce?.change_in_oi !== null && r.ce?.change_in_oi !== undefined && r.ce.change_in_oi !== 0) {
      allChanges.push({
        strike_price: r.strike_price,
        side: 'CE',
        change_in_oi: r.ce.change_in_oi,
        oi: r.ce.oi,
        ltp: r.ce.ltp,
        buildup: r.ce.buildup,
      });
    }
    if (r.pe?.change_in_oi !== null && r.pe?.change_in_oi !== undefined && r.pe.change_in_oi !== 0) {
      allChanges.push({
        strike_price: r.strike_price,
        side: 'PE',
        change_in_oi: r.pe.change_in_oi,
        oi: r.pe.oi,
        ltp: r.pe.ltp,
        buildup: r.pe.buildup,
      });
    }
  }

  const significantAdditions = allChanges
    .filter((c) => c.change_in_oi > 0)
    .sort((a, b) => b.change_in_oi - a.change_in_oi)
    .slice(0, 8);

  const significantUnwindings = allChanges
    .filter((c) => c.change_in_oi < 0)
    .sort((a, b) => a.change_in_oi - b.change_in_oi)
    .slice(0, 8);

  return {
    supportLevels: peEntries,
    resistanceLevels: ceEntries,
    concentrationZones: zones,
    significantAdditions,
    significantUnwindings,
  };
}

export function buildBuildupSummary(paired: PairedStrikeRow[]): BuildupBucket[] {
  const types: BuildupType[] = [
    'Long Buildup',
    'Short Buildup',
    'Short Covering',
    'Long Unwinding',
    'Neutral',
    'Insufficient Data',
  ];
  const counts = new Map<BuildupType, { ce: number; pe: number }>();
  for (const t of types) counts.set(t, { ce: 0, pe: 0 });

  for (const row of paired) {
    if (row.ce) {
      const c = counts.get(row.ce.buildup)!;
      c.ce += 1;
    }
    if (row.pe) {
      const c = counts.get(row.pe.buildup)!;
      c.pe += 1;
    }
  }

  return types.map((t) => {
    const c = counts.get(t)!;
    return {
      type: t,
      ce_count: c.ce,
      pe_count: c.pe,
      total_count: c.ce + c.pe,
    };
  });
}

export function computeFullAnalytics(
  db: DatabaseSync,
  tradeDate: string,
  expiryDate: string,
  instrument: string
): FullAnalyticsResponse {
  const rawRows = db
    .prepare(
      `SELECT * FROM option_chain
       WHERE trade_date = ? AND expiry_date = ? AND instrument = ?
       ORDER BY strike_price ASC`
    )
    .all(tradeDate, expiryDate, instrument) as unknown as RawOptionRow[];

  const spotPrice = getSpotPrice(db, tradeDate, expiryDate, instrument);
  const { paired, atmStrike } = buildPairedStrikes(rawRows, spotPrice);
  const { curve, maxPainStrike } = calculateMaxPainCurve(paired);
  const summary = computeSummaryFromPaired(
    tradeDate,
    expiryDate,
    instrument,
    spotPrice,
    paired,
    atmStrike,
    maxPainStrike
  );
  const sr = buildSupportResistance(paired, summary.total_ce_oi, summary.total_pe_oi);
  const buildupSummary = buildBuildupSummary(paired);

  return {
    summary,
    strikes: paired,
    max_pain_curve: curve,
    support_levels: sr.supportLevels,
    resistance_levels: sr.resistanceLevels,
    concentration_zones: sr.concentrationZones,
    significant_additions: sr.significantAdditions,
    significant_unwindings: sr.significantUnwindings,
    buildup_summary: buildupSummary,
  };
}

export function computeHistoricalTrend(
  db: DatabaseSync,
  expiryDate: string,
  instrument: string
): HistoricalTrendPoint[] {
  const rows = db
    .prepare(
      `SELECT
         td.trade_date,
         td.spot_price,
         ms.total_ce_oi,
         ms.total_pe_oi,
         ms.total_ce_oi_change,
         ms.total_pe_oi_change,
         ms.total_ce_volume,
         ms.total_pe_volume,
         ms.pcr_oi,
         ms.pcr_volume,
         ms.max_pain,
         ms.highest_ce_oi_strike,
         ms.highest_pe_oi_strike
       FROM trading_days td
       LEFT JOIN market_summary ms
         ON td.trade_date = ms.trade_date
         AND td.expiry_date = ms.expiry_date
         AND td.instrument = ms.instrument
       WHERE td.expiry_date = ? AND td.instrument = ?
       ORDER BY td.trade_date ASC`
    )
    .all(expiryDate, instrument) as unknown as HistoricalTrendPoint[];

  return rows;
}

export function compareTwoDates(
  db: DatabaseSync,
  dateA: string,
  dateB: string,
  expiryDate: string,
  instrument: string
): HistoricalComparisonResponse {
  const analyticsA = computeFullAnalytics(db, dateA, expiryDate, instrument);
  const analyticsB = computeFullAnalytics(db, dateB, expiryDate, instrument);

  const mapA = new Map(analyticsA.strikes.map((s) => [s.strike_price, s]));
  const mapB = new Map(analyticsB.strikes.map((s) => [s.strike_price, s]));
  const allStrikes = Array.from(new Set([...mapA.keys(), ...mapB.keys()])).sort((a, b) => a - b);

  const strikeMovements: StrikeMovementRow[] = allStrikes.map((strike) => {
    const a = mapA.get(strike);
    const b = mapB.get(strike);
    const aCeOi = a?.ce?.oi ?? null;
    const bCeOi = b?.ce?.oi ?? null;
    const aPeOi = a?.pe?.oi ?? null;
    const bPeOi = b?.pe?.oi ?? null;

    return {
      strike_price: strike,
      date_a_ce_oi: aCeOi,
      date_b_ce_oi: bCeOi,
      ce_oi_diff: aCeOi !== null && bCeOi !== null ? bCeOi - aCeOi : null,
      date_a_pe_oi: aPeOi,
      date_b_pe_oi: bPeOi,
      pe_oi_diff: aPeOi !== null && bPeOi !== null ? bPeOi - aPeOi : null,
      date_a_ce_ltp: a?.ce?.ltp ?? null,
      date_b_ce_ltp: b?.ce?.ltp ?? null,
      date_a_pe_ltp: a?.pe?.ltp ?? null,
      date_b_pe_ltp: b?.pe?.ltp ?? null,
    };
  });

  return {
    date_a: dateA,
    date_b: dateB,
    expiry_date: expiryDate,
    instrument,
    summary_a: analyticsA.strikes.length > 0 ? analyticsA.summary : null,
    summary_b: analyticsB.strikes.length > 0 ? analyticsB.summary : null,
    sr_a: {
      resistance: analyticsA.resistance_levels,
      support: analyticsA.support_levels,
    },
    sr_b: {
      resistance: analyticsB.resistance_levels,
      support: analyticsB.support_levels,
    },
    strike_movements: strikeMovements,
  };
}
