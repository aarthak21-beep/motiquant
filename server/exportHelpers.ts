import type { FullAnalyticsResponse, PairedStrikeRow } from '../src/types.ts';

function csvEscape(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function xmlEscape(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface FlatNormalizedRow {
  trade_date: string;
  expiry_date: string;
  instrument: string;
  option_type: string;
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

export function buildNormalizedCsv(rows: FlatNormalizedRow[], includeBom = false): string {
  const headers = [
    'trade_date',
    'expiry_date',
    'instrument',
    'option_type',
    'strike_price',
    'oi',
    'change_in_oi',
    'volume',
    'iv',
    'ltp',
    'price_change',
    'bid_qty',
    'bid_price',
    'ask_price',
    'ask_qty',
  ];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(
      [
        csvEscape(r.trade_date),
        csvEscape(r.expiry_date),
        csvEscape(r.instrument),
        csvEscape(r.option_type),
        csvEscape(r.strike_price),
        csvEscape(r.oi),
        csvEscape(r.change_in_oi),
        csvEscape(r.volume),
        csvEscape(r.iv),
        csvEscape(r.ltp),
        csvEscape(r.price_change),
        csvEscape(r.bid_qty),
        csvEscape(r.bid_price),
        csvEscape(r.ask_price),
        csvEscape(r.ask_qty),
      ].join(',')
    );
  }
  const content = lines.join('\r\n');
  return includeBom ? `\uFEFF${content}` : content;
}

export function buildSummaryCsv(analytics: FullAnalyticsResponse, includeBom = false): string {
  const s = analytics.summary;
  const lines: string[] = ['Metric,Value'];
  const entries: Array<[string, unknown]> = [
    ['Instrument', s.instrument],
    ['Trade Date', s.trade_date],
    ['Expiry Date', s.expiry_date],
    ['Spot Price', s.spot_price ?? 'N/A'],
    ['ATM Strike', s.atm_strike ?? 'N/A'],
    ['Total Call OI', s.total_ce_oi ?? 'N/A'],
    ['Total Put OI', s.total_pe_oi ?? 'N/A'],
    ['Total Call OI Change', s.total_ce_oi_change ?? 'N/A'],
    ['Total Put OI Change', s.total_pe_oi_change ?? 'N/A'],
    ['Total Call Volume', s.total_ce_volume ?? 'N/A'],
    ['Total Put Volume', s.total_pe_volume ?? 'N/A'],
    ['PCR (OI)', s.pcr_oi !== null ? s.pcr_oi.toFixed(4) : 'N/A'],
    ['PCR (Volume)', s.pcr_volume !== null ? s.pcr_volume.toFixed(4) : 'N/A'],
    ['Max Pain', s.max_pain ?? 'N/A'],
    ['Highest Call OI Strike', s.highest_ce_oi_strike ?? 'N/A'],
    ['Highest Call OI', s.highest_ce_oi ?? 'N/A'],
    ['Highest Put OI Strike', s.highest_pe_oi_strike ?? 'N/A'],
    ['Highest Put OI', s.highest_pe_oi ?? 'N/A'],
    ['Highest Call OI Addition Strike', s.highest_ce_oi_add_strike ?? 'N/A'],
    ['Highest Call OI Addition', s.highest_ce_oi_add ?? 'N/A'],
    ['Highest Put OI Addition Strike', s.highest_pe_oi_add_strike ?? 'N/A'],
    ['Highest Put OI Addition', s.highest_pe_oi_add ?? 'N/A'],
  ];

  for (const [k, v] of entries) {
    lines.push(`${csvEscape(k)},${csvEscape(v)}`);
  }

  lines.push('');
  lines.push('Support & Resistance Levels,Side,Strike,OI,Change in OI,Share %');
  for (const r of analytics.resistance_levels) {
    lines.push(
      `Resistance (${r.strength}),CE,${r.strike_price},${r.oi},${r.change_in_oi ?? ''},${r.share_pct.toFixed(2)}%`
    );
  }
  for (const p of analytics.support_levels) {
    lines.push(
      `Support (${p.strength}),PE,${p.strike_price},${p.oi},${p.change_in_oi ?? ''},${p.share_pct.toFixed(2)}%`
    );
  }

  const content = lines.join('\r\n');
  return includeBom ? `\uFEFF${content}` : content;
}

function makeXmlCell(value: unknown, forceString = false): string {
  if (value === null || value === undefined || value === '') {
    return '<Cell><Data ss:Type="String"></Data></Cell>';
  }
  if (!forceString && typeof value === 'number' && Number.isFinite(value)) {
    return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
  }
  return `<Cell><Data ss:Type="String">${xmlEscape(value)}</Data></Cell>`;
}

function makeXmlRow(cells: Array<{ val: unknown; str?: boolean }>): string {
  return `<Row>${cells.map((c) => makeXmlCell(c.val, c.str)).join('')}</Row>`;
}

export function buildExcelWorkbookXml(
  analytics: FullAnalyticsResponse,
  pairedStrikes: PairedStrikeRow[]
): string {
  const s = analytics.summary;

  const summaryRows: string[] = [
    makeXmlRow([{ val: 'MotiQuant Pro — Analysis Summary', str: true }, { val: '', str: true }]),
    makeXmlRow([{ val: 'Instrument', str: true }, { val: s.instrument, str: true }]),
    makeXmlRow([{ val: 'Trade Date', str: true }, { val: s.trade_date, str: true }]),
    makeXmlRow([{ val: 'Expiry Date', str: true }, { val: s.expiry_date, str: true }]),
    makeXmlRow([{ val: 'Spot Price', str: true }, { val: s.spot_price ?? 'N/A' }]),
    makeXmlRow([{ val: 'ATM Strike', str: true }, { val: s.atm_strike ?? 'N/A' }]),
    makeXmlRow([{ val: 'Total Call OI', str: true }, { val: s.total_ce_oi ?? 'N/A' }]),
    makeXmlRow([{ val: 'Total Put OI', str: true }, { val: s.total_pe_oi ?? 'N/A' }]),
    makeXmlRow([{ val: 'Total Call OI Change', str: true }, { val: s.total_ce_oi_change ?? 'N/A' }]),
    makeXmlRow([{ val: 'Total Put OI Change', str: true }, { val: s.total_pe_oi_change ?? 'N/A' }]),
    makeXmlRow([{ val: 'Total Call Volume', str: true }, { val: s.total_ce_volume ?? 'N/A' }]),
    makeXmlRow([{ val: 'Total Put Volume', str: true }, { val: s.total_pe_volume ?? 'N/A' }]),
    makeXmlRow([{ val: 'PCR (OI)', str: true }, { val: s.pcr_oi !== null ? Number(s.pcr_oi.toFixed(4)) : 'N/A' }]),
    makeXmlRow([{ val: 'PCR (Volume)', str: true }, { val: s.pcr_volume !== null ? Number(s.pcr_volume.toFixed(4)) : 'N/A' }]),
    makeXmlRow([{ val: 'Max Pain', str: true }, { val: s.max_pain ?? 'N/A' }]),
    makeXmlRow([{ val: 'Highest Call OI Strike', str: true }, { val: s.highest_ce_oi_strike ?? 'N/A' }]),
    makeXmlRow([{ val: 'Highest Put OI Strike', str: true }, { val: s.highest_pe_oi_strike ?? 'N/A' }]),
    makeXmlRow([{ val: 'Highest Call OI Add Strike', str: true }, { val: s.highest_ce_oi_add_strike ?? 'N/A' }]),
    makeXmlRow([{ val: 'Highest Put OI Add Strike', str: true }, { val: s.highest_pe_oi_add_strike ?? 'N/A' }]),
  ];

  const chainHeaders = [
    'CE Buildup',
    'CE OI',
    'CE Chng OI',
    'CE Vol',
    'CE IV',
    'CE LTP',
    'CE Chng',
    'STRIKE',
    'PE Chng',
    'PE LTP',
    'PE IV',
    'PE Vol',
    'PE Chng OI',
    'PE OI',
    'PE Buildup',
  ];

  const chainRows: string[] = [
    makeXmlRow(chainHeaders.map((h) => ({ val: h, str: true }))),
    ...pairedStrikes.map((r) =>
      makeXmlRow([
        { val: r.ce?.buildup ?? 'N/A', str: true },
        { val: r.ce?.oi ?? '' },
        { val: r.ce?.change_in_oi ?? '' },
        { val: r.ce?.volume ?? '' },
        { val: r.ce?.iv ?? '' },
        { val: r.ce?.ltp ?? '' },
        { val: r.ce?.price_change ?? '' },
        { val: r.strike_price },
        { val: r.pe?.price_change ?? '' },
        { val: r.pe?.ltp ?? '' },
        { val: r.pe?.iv ?? '' },
        { val: r.pe?.volume ?? '' },
        { val: r.pe?.change_in_oi ?? '' },
        { val: r.pe?.oi ?? '' },
        { val: r.pe?.buildup ?? 'N/A', str: true },
      ])
    ),
  ];

  const srRows: string[] = [
    makeXmlRow([
      { val: 'Type', str: true },
      { val: 'Strength', str: true },
      { val: 'Side', str: true },
      { val: 'Strike', str: true },
      { val: 'OI', str: true },
      { val: 'Chng in OI', str: true },
      { val: 'Share %', str: true },
    ]),
    ...analytics.resistance_levels.map((r) =>
      makeXmlRow([
        { val: 'Resistance', str: true },
        { val: r.strength, str: true },
        { val: r.side, str: true },
        { val: r.strike_price },
        { val: r.oi },
        { val: r.change_in_oi ?? '' },
        { val: Number(r.share_pct.toFixed(2)) },
      ])
    ),
    ...analytics.support_levels.map((p) =>
      makeXmlRow([
        { val: 'Support', str: true },
        { val: p.strength, str: true },
        { val: p.side, str: true },
        { val: p.strike_price },
        { val: p.oi },
        { val: p.change_in_oi ?? '' },
        { val: Number(p.share_pct.toFixed(2)) },
      ])
    ),
  ];

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Market Summary">
    <Table>${summaryRows.join('\n')}</Table>
  </Worksheet>
  <Worksheet ss:Name="Option Chain">
    <Table>${chainRows.join('\n')}</Table>
  </Worksheet>
  <Worksheet ss:Name="Support and Resistance">
    <Table>${srRows.join('\n')}</Table>
  </Worksheet>
</Workbook>`;
}
