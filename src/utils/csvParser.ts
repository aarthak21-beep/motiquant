import type {
  ColumnMappingConfig,
  CsvLayoutMode,
  CsvSideMapping,
  OptionRecordInput,
  OptionType,
} from '../types';

export interface ParsedCsvDocument {
  rows: string[][];
  detectedHeaderRowIndex: number;
  headers: string[];
  detectedSpotHint: number | null;
  suggestedMapping: ColumnMappingConfig;
}

export interface CsvValidationIssue {
  rowNumber: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface NormalizedCsvOutput {
  records: OptionRecordInput[];
  issues: CsvValidationIssue[];
  uniqueStrikesCount: number;
  duplicateStrikesInFile: number[];
  previewPaired: Array<{
    strike_price: number;
    ce: OptionRecordInput | null;
    pe: OptionRecordInput | null;
  }>;
}

export function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function normalizeHeaderToken(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/\.\d+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectHeaderRow(rows: string[][]): number {
  const limit = Math.min(rows.length, 25);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < limit; i++) {
    const row = rows[i];
    let score = 0;
    let hasStrike = false;
    let hasOiOrLtp = false;

    for (const cell of row) {
      const token = normalizeHeaderToken(cell);
      if (token === 'STRIKE' || token === 'STRIKE PRICE') {
        score += 10;
        hasStrike = true;
      } else if (
        token === 'OI' ||
        token === 'OPEN INTEREST' ||
        token === 'CHNG IN OI' ||
        token === 'CHANGE IN OI' ||
        token === 'LTP' ||
        token === 'VOLUME' ||
        token === 'IV' ||
        token === 'CHNG' ||
        token === 'BID' ||
        token === 'ASK'
      ) {
        score += 3;
        hasOiOrLtp = true;
      } else if (token === 'OPTION TYPE' || token === 'TYPE') {
        score += 4;
      }
    }

    if (hasStrike && hasOiOrLtp && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

export function extractSpotPriceHint(rows: string[][], headerIdx: number): number | null {
  for (let i = 0; i < headerIdx; i++) {
    const line = rows[i].join(' ');
    const match = line.match(/(?:underlying|spot|nifty\s*50|index)\D{0,20}([\d,]+\.\d+|[\d,]{5,})/i);
    if (match) {
      const num = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(num) && num > 1000 && num < 200000) {
        return num;
      }
    }
  }
  return null;
}

function emptySideMapping(): CsvSideMapping {
  return {
    oi: null,
    change_in_oi: null,
    volume: null,
    iv: null,
    ltp: null,
    price_change: null,
    bid_qty: null,
    bid_price: null,
    ask_price: null,
    ask_qty: null,
  };
}

function matchSideField(rawHeader: string): keyof CsvSideMapping | null {
  const token = normalizeHeaderToken(rawHeader);
  if (token === 'OI' || token === 'OPEN INTEREST' || token === 'CE OI' || token === 'PE OI') {
    return 'oi';
  }
  if (
    token === 'CHNG IN OI' ||
    token === 'CHANGE IN OI' ||
    token === 'OI CHNG' ||
    token === 'OI CHANGE' ||
    token === 'CHG IN OI'
  ) {
    return 'change_in_oi';
  }
  if (token === 'VOLUME' || token === 'VOL' || token === 'TOTAL TRADED VOLUME') {
    return 'volume';
  }
  if (token === 'IV' || token === 'IMPLIED VOLATILITY') {
    return 'iv';
  }
  if (token === 'LTP' || token === 'LAST PRICE' || token === 'CLOSE') {
    return 'ltp';
  }
  if (
    token === 'CHNG' ||
    token === 'CHANGE' ||
    token === 'PRICE CHANGE' ||
    token === 'NET CHNG' ||
    token === 'NET CHANGE'
  ) {
    return 'price_change';
  }
  if (token === 'BID QTY' || token === 'BID QUANTITY') {
    return 'bid_qty';
  }
  if (token === 'BID' || token === 'BID PRICE') {
    return 'bid_price';
  }
  if (token === 'ASK' || token === 'ASK PRICE') {
    return 'ask_price';
  }
  if (token === 'ASK QTY' || token === 'ASK QUANTITY') {
    return 'ask_qty';
  }
  return null;
}

export function inferColumnMapping(
  headers: string[],
  headerRowIndex: number
): ColumnMappingConfig {
  let strikeCol: number | null = null;
  let optionTypeCol: number | null = null;

  for (let i = 0; i < headers.length; i++) {
    const token = normalizeHeaderToken(headers[i]);
    if (strikeCol === null && (token === 'STRIKE' || token === 'STRIKE PRICE')) {
      strikeCol = i;
    }
    if (
      optionTypeCol === null &&
      (token === 'OPTION TYPE' || token === 'TYPE' || token === 'OPT TYPE')
    ) {
      optionTypeCol = i;
    }
  }

  const ce = emptySideMapping();
  const pe = emptySideMapping();

  // Check if duplicate headers or columns on both sides of STRIKE indicate side-by-side NSE layout
  const hasColumnsAfterStrike =
    strikeCol !== null && strikeCol > 0 && strikeCol < headers.length - 1;
  const hasDotOneHeaders = headers.some((h) => /\.\d+$/.test(h.trim()));

  const layout: CsvLayoutMode =
    optionTypeCol !== null && !hasColumnsAfterStrike && !hasDotOneHeaders
      ? 'normalized_flat'
      : 'nse_side_by_side';

  if (layout === 'normalized_flat') {
    for (let i = 0; i < headers.length; i++) {
      if (i === strikeCol || i === optionTypeCol) continue;
      const field = matchSideField(headers[i]);
      if (field && ce[field] === null) {
        ce[field] = i;
      }
    }
  } else {
    for (let i = 0; i < headers.length; i++) {
      if (i === strikeCol) continue;
      const raw = headers[i].trim();
      const field = matchSideField(raw);
      if (!field) continue;

      const isExplicitPe =
        /\.\d+$/.test(raw) || /\bPE\b|\bPUT\b/i.test(raw) || (strikeCol !== null && i > strikeCol);
      const isExplicitCe = /\bCE\b|\bCALL\b/i.test(raw) || (strikeCol !== null && i < strikeCol);

      if (isExplicitPe && !/\bCE\b|\bCALL\b/i.test(raw)) {
        if (pe[field] === null) pe[field] = i;
      } else if (isExplicitCe) {
        if (ce[field] === null) ce[field] = i;
      } else {
        if (ce[field] === null) ce[field] = i;
        else if (pe[field] === null) pe[field] = i;
      }
    }
  }

  return {
    layout,
    headerRowIndex,
    strikeCol,
    optionTypeCol,
    ce,
    pe,
  };
}

export function analyzeCsvText(text: string): ParsedCsvDocument {
  const rows = parseCsvMatrix(text);
  const detectedHeaderRowIndex = detectHeaderRow(rows);
  const headers = rows[detectedHeaderRowIndex] ?? [];
  const detectedSpotHint = extractSpotPriceHint(rows, detectedHeaderRowIndex);
  const suggestedMapping = inferColumnMapping(headers, detectedHeaderRowIndex);

  return {
    rows,
    detectedHeaderRowIndex,
    headers,
    detectedSpotHint,
    suggestedMapping,
  };
}

export function parseCsvNumeric(
  raw: string | undefined,
  rowNumber: number,
  fieldLabel: string,
  issues: CsvValidationIssue[]
): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (
    trimmed === '' ||
    trimmed === '-' ||
    trimmed === '--' ||
    trimmed.toUpperCase() === 'NA' ||
    trimmed.toUpperCase() === 'N/A'
  ) {
    return null;
  }
  const normalized = trimmed.replace(/,/g, '').replace(/%$/, '');
  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    issues.push({
      rowNumber,
      severity: 'warning',
      message: `Row ${rowNumber}: Invalid numeric value "${trimmed}" in ${fieldLabel}; stored as N/A.`,
    });
    return null;
  }
  return num;
}

export function buildNormalizedRecords(
  rows: string[][],
  mapping: ColumnMappingConfig
): NormalizedCsvOutput {
  const issues: CsvValidationIssue[] = [];
  const records: OptionRecordInput[] = [];
  const seenKeys = new Set<string>();
  const duplicateStrikesSet = new Set<number>();

  if (mapping.strikeCol === null) {
    issues.push({
      rowNumber: mapping.headerRowIndex + 1,
      severity: 'error',
      message: 'STRIKE column is not mapped. Select the Strike Price column before importing.',
    });
    return {
      records: [],
      issues,
      uniqueStrikesCount: 0,
      duplicateStrikesInFile: [],
      previewPaired: [],
    };
  }

  if (mapping.layout === 'normalized_flat' && mapping.optionTypeCol === null) {
    issues.push({
      rowNumber: mapping.headerRowIndex + 1,
      severity: 'error',
      message: 'Option Type (CE/PE) column is required for flat CSV layout.',
    });
    return {
      records: [],
      issues,
      uniqueStrikesCount: 0,
      duplicateStrikesInFile: [],
      previewPaired: [],
    };
  }

  const hasCeMapping = Object.values(mapping.ce).some((v) => v !== null);
  const hasPeMapping = Object.values(mapping.pe).some((v) => v !== null);

  if (mapping.layout === 'nse_side_by_side' && !hasCeMapping && !hasPeMapping) {
    issues.push({
      rowNumber: mapping.headerRowIndex + 1,
      severity: 'error',
      message: 'No CE or PE data columns are mapped. Map at least OI, LTP, or Volume.',
    });
    return {
      records: [],
      issues,
      uniqueStrikesCount: 0,
      duplicateStrikesInFile: [],
      previewPaired: [],
    };
  }

  const readSide = (
    row: string[],
    sideMap: CsvSideMapping,
    rowNum: number,
    sideLabel: OptionType
  ): Omit<OptionRecordInput, 'option_type' | 'strike_price'> => {
    const get = (idx: number | null, label: string) =>
      idx !== null ? parseCsvNumeric(row[idx], rowNum, `${sideLabel} ${label}`, issues) : null;

    return {
      oi: get(sideMap.oi, 'OI'),
      change_in_oi: get(sideMap.change_in_oi, 'Chng in OI'),
      volume: get(sideMap.volume, 'Volume'),
      iv: get(sideMap.iv, 'IV'),
      ltp: get(sideMap.ltp, 'LTP'),
      price_change: get(sideMap.price_change, 'Price Chng'),
      bid_qty: get(sideMap.bid_qty, 'Bid Qty'),
      bid_price: get(sideMap.bid_price, 'Bid Price'),
      ask_price: get(sideMap.ask_price, 'Ask Price'),
      ask_qty: get(sideMap.ask_qty, 'Ask Qty'),
    };
  };

  for (let i = mapping.headerRowIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 1;
    if (!row || row.every((c) => c === '')) continue;

    const rawStrike = row[mapping.strikeCol];
    if (!rawStrike || rawStrike === '-' || rawStrike.toUpperCase() === 'TOTAL') {
      continue;
    }

    const strikeClean = rawStrike.replace(/,/g, '').trim();
    const strikePrice = Number(strikeClean);
    if (!Number.isFinite(strikePrice) || strikePrice <= 0) {
      issues.push({
        rowNumber: rowNum,
        severity: 'warning',
        message: `Row ${rowNum}: Skipping row with invalid strike price "${rawStrike}".`,
      });
      continue;
    }

    if (mapping.layout === 'normalized_flat') {
      const rawType = (row[mapping.optionTypeCol!] || '').trim().toUpperCase();
      const optionType: OptionType | null =
        rawType === 'CE' || rawType === 'CALL'
          ? 'CE'
          : rawType === 'PE' || rawType === 'PUT'
            ? 'PE'
            : null;
      if (!optionType) {
        issues.push({
          rowNumber: rowNum,
          severity: 'warning',
          message: `Row ${rowNum}: Unknown option type "${rawType}" at strike ${strikePrice}; expected CE or PE.`,
        });
        continue;
      }

      const key = `${optionType}:${strikePrice}`;
      if (seenKeys.has(key)) {
        duplicateStrikesSet.add(strikePrice);
        issues.push({
          rowNumber: rowNum,
          severity: 'warning',
          message: `Row ${rowNum}: Duplicate ${optionType} strike ${strikePrice} in CSV file; keeping first occurrence.`,
        });
        continue;
      }
      seenKeys.add(key);

      const data = readSide(row, mapping.ce, rowNum, optionType);
      records.push({
        option_type: optionType,
        strike_price: strikePrice,
        ...data,
      });
    } else {
      if (hasCeMapping) {
        const keyCe = `CE:${strikePrice}`;
        if (seenKeys.has(keyCe)) {
          duplicateStrikesSet.add(strikePrice);
          issues.push({
            rowNumber: rowNum,
            severity: 'warning',
            message: `Row ${rowNum}: Duplicate strike ${strikePrice} in CSV file; keeping first occurrence.`,
          });
        } else {
          seenKeys.add(keyCe);
          const ceData = readSide(row, mapping.ce, rowNum, 'CE');
          records.push({
            option_type: 'CE',
            strike_price: strikePrice,
            ...ceData,
          });
        }
      }

      if (hasPeMapping) {
        const keyPe = `PE:${strikePrice}`;
        if (!seenKeys.has(keyPe)) {
          seenKeys.add(keyPe);
          const peData = readSide(row, mapping.pe, rowNum, 'PE');
          records.push({
            option_type: 'PE',
            strike_price: strikePrice,
            ...peData,
          });
        }
      }
    }
  }

  if (records.length === 0) {
    issues.push({
      rowNumber: mapping.headerRowIndex + 1,
      severity: 'error',
      message: 'No valid option chain rows could be extracted from the CSV file.',
    });
  }

  const pairedMap = new Map<
    number,
    { strike_price: number; ce: OptionRecordInput | null; pe: OptionRecordInput | null }
  >();
  for (const r of records) {
    const entry = pairedMap.get(r.strike_price) ?? {
      strike_price: r.strike_price,
      ce: null,
      pe: null,
    };
    if (r.option_type === 'CE') entry.ce = r;
    else entry.pe = r;
    pairedMap.set(r.strike_price, entry);
  }

  const previewPaired = Array.from(pairedMap.values()).sort(
    (a, b) => a.strike_price - b.strike_price
  );

  return {
    records,
    issues,
    uniqueStrikesCount: pairedMap.size,
    duplicateStrikesInFile: Array.from(duplicateStrikesSet).sort((a, b) => a - b),
    previewPaired,
  };
}
