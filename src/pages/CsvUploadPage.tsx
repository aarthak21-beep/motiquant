import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  SlidersHorizontal,
  UploadCloud,
} from 'lucide-react';
import type {
  ColumnMappingConfig,
  CsvSideMapping,
  DuplicatePolicy,
} from '../types';
import {
  analyzeCsvText,
  buildNormalizedRecords,
  inferColumnMapping,
  type ParsedCsvDocument,
} from '../utils/csvParser';
import { checkDuplicateKeys, submitCsvImport } from '../api/client';
import { formatNumber, formatPrice, formatSignedNumber, formatStrike } from '../utils/formatters';
import { Panel } from '../components/SharedUi';

interface CsvUploadPageProps {
  defaultInstrument: string;
  defaultDuplicatePolicy: DuplicatePolicy;
  onImportSuccess: (meta: {
    tradeDate: string;
    expiryDate: string;
    instrument: string;
  }) => Promise<void>;
}

const SIDE_FIELDS: Array<{ key: keyof CsvSideMapping; label: string }> = [
  { key: 'oi', label: 'OI' },
  { key: 'change_in_oi', label: 'Chng in OI' },
  { key: 'volume', label: 'Volume' },
  { key: 'iv', label: 'IV' },
  { key: 'ltp', label: 'LTP' },
  { key: 'price_change', label: 'Price Chng' },
  { key: 'bid_qty', label: 'Bid Qty' },
  { key: 'bid_price', label: 'Bid Price' },
  { key: 'ask_price', label: 'Ask Price' },
  { key: 'ask_qty', label: 'Ask Qty' },
];

export function CsvUploadPage({
  defaultInstrument,
  defaultDuplicatePolicy,
  onImportSuccess,
}: CsvUploadPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [fileObj, setFileObj] = useState<File | null>(null);
  const [filename, setFilename] = useState<string>('');
  const [rawCsvText, setRawCsvText] = useState<string>('');
  const [parsedDoc, setParsedDoc] = useState<ParsedCsvDocument | null>(null);
  const [mapping, setMapping] = useState<ColumnMappingConfig | null>(null);
  const [showMapping, setShowMapping] = useState(false);

  const [tradeDate, setTradeDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState<string>('');
  const [instrument, setInstrument] = useState<string>(defaultInstrument || 'NIFTY 50');
  const [spotPriceInput, setSpotPriceInput] = useState<string>('');

  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const [duplicatePrompt, setDuplicatePrompt] = useState<{
    duplicateCount: number;
    incomingCount: number;
    existingSliceCount: number;
  } | null>(null);

  const [importResult, setImportResult] = useState<{
    inserted: number;
    replaced: number;
    skipped: number;
    total: number;
    tradeDate: string;
    expiryDate: string;
    instrument: string;
  } | null>(null);

  const loadCsvContent = (text: string, name: string, file: File | null) => {
    setParseError(null);
    setImportResult(null);
    setDuplicatePrompt(null);

    if (!text.trim()) {
      setParseError('The selected CSV file is empty.');
      setParsedDoc(null);
      setMapping(null);
      return;
    }

    try {
      const doc = analyzeCsvText(text);
      if (doc.rows.length < 2) {
        setParseError('CSV must contain a header row and at least one data row.');
        setParsedDoc(null);
        setMapping(null);
        return;
      }

      setFileObj(file);
      setFilename(name);
      setRawCsvText(text);
      setParsedDoc(doc);
      setMapping(doc.suggestedMapping);
      if (doc.detectedSpotHint !== null && !spotPriceInput) {
        setSpotPriceInput(String(doc.detectedSpotHint));
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to parse CSV file.');
    }
  };

  const handleFileSelected = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['csv', 'txt'].includes(ext)) {
      setParseError('Unsupported file format. Please upload a .csv or .txt file.');
      return;
    }
    if (file.size === 0) {
      setParseError('Uploaded file is empty (0 bytes).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setParseError('File exceeds the 15 MB limit.');
      return;
    }
    const text = await file.text();
    loadCsvContent(text, file.name, file);
  };

  const handleLoadSample = async (sample: 'day1' | 'day2') => {
    const url =
      sample === 'day1'
        ? '/samples/nifty_eod_2026_12_11.csv'
        : '/samples/nifty_eod_2026_12_12.csv';
    const sampleName =
      sample === 'day1' ? 'nifty_eod_2026_12_11.csv' : 'nifty_eod_2026_12_12.csv';
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch sample CSV.');
      const text = await res.text();
      setTradeDate(sample === 'day1' ? '2026-12-11' : '2026-12-12');
      setExpiryDate('2026-12-18');
      setInstrument('NIFTY 50');
      setSpotPriceInput(sample === 'day1' ? '24312.40' : '24438.65');
      loadCsvContent(text, sampleName, null);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Could not load sample file.');
    }
  };

  const normalizedOutput = useMemo(() => {
    if (!parsedDoc || !mapping) return null;
    return buildNormalizedRecords(parsedDoc.rows, mapping);
  }, [parsedDoc, mapping]);

  const blockingErrors = useMemo(() => {
    const errs: string[] = [];
    if (!tradeDate || !/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)) {
      errs.push('Enter a valid Trade Date (YYYY-MM-DD).');
    }
    if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
      errs.push('Enter a valid Expiry Date (YYYY-MM-DD).');
    }
    if (tradeDate && expiryDate && expiryDate < tradeDate) {
      errs.push('Expiry Date cannot be earlier than Trade Date.');
    }
    if (!instrument.trim()) {
      errs.push('Instrument name is required.');
    }
    if (spotPriceInput.trim() !== '') {
      const sp = Number(spotPriceInput);
      if (!Number.isFinite(sp) || sp <= 0) {
        errs.push('Spot price must be a positive number or left blank.');
      }
    }
    if (normalizedOutput) {
      for (const issue of normalizedOutput.issues) {
        if (issue.severity === 'error') errs.push(issue.message);
      }
    }
    return errs;
  }, [tradeDate, expiryDate, instrument, spotPriceInput, normalizedOutput]);

  const warnings = useMemo(() => {
    if (!normalizedOutput) return [];
    return normalizedOutput.issues.filter((i) => i.severity === 'warning');
  }, [normalizedOutput]);

  const handleHeaderRowChange = (newRowIdx: number) => {
    if (!parsedDoc) return;
    const newHeaders = parsedDoc.rows[newRowIdx] ?? [];
    const newMap = inferColumnMapping(newHeaders, newRowIdx);
    setParsedDoc({
      ...parsedDoc,
      detectedHeaderRowIndex: newRowIdx,
      headers: newHeaders,
    });
    setMapping(newMap);
  };

  const updateSideColumn = (
    side: 'ce' | 'pe',
    field: keyof CsvSideMapping,
    colVal: string
  ) => {
    if (!mapping) return;
    const colIdx = colVal === '' ? null : Number(colVal);
    setMapping({
      ...mapping,
      [side]: {
        ...mapping[side],
        [field]: colIdx,
      },
    });
  };

  const executeImport = async (policy: DuplicatePolicy) => {
    if (!normalizedOutput || blockingErrors.length > 0) return;
    if (policy === 'cancel') {
      setDuplicatePrompt(null);
      return;
    }

    setImporting(true);
    setParseError(null);
    try {
      const spotPrice = spotPriceInput.trim() === '' ? null : Number(spotPriceInput);
      const res = await submitCsvImport({
        file: fileObj,
        rawCsvText,
        filename: filename || 'manual_upload.csv',
        tradeDate,
        expiryDate,
        instrument: instrument.trim(),
        spotPrice,
        duplicatePolicy: policy,
        records: normalizedOutput.records,
      });

      setDuplicatePrompt(null);
      setImportResult({
        inserted: res.inserted_count,
        replaced: res.replaced_count,
        skipped: res.skipped_count,
        total: res.total_processed,
        tradeDate,
        expiryDate,
        instrument: instrument.trim(),
      });

      await onImportSuccess({
        tradeDate,
        expiryDate,
        instrument: instrument.trim(),
      });
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmClick = async () => {
    if (!normalizedOutput || blockingErrors.length > 0) return;
    setImporting(true);
    setParseError(null);
    try {
      const keys = normalizedOutput.records.map((r) => ({
        option_type: r.option_type,
        strike_price: r.strike_price,
      }));
      const dupCheck = await checkDuplicateKeys(
        tradeDate,
        expiryDate,
        instrument.trim(),
        keys
      );

      if (dupCheck.duplicate_count > 0) {
        setDuplicatePrompt({
          duplicateCount: dupCheck.duplicate_count,
          incomingCount: dupCheck.incoming_count,
          existingSliceCount: dupCheck.existing_slice_records,
        });
        setImporting(false);
        return;
      }

      await executeImport(defaultDuplicatePolicy === 'cancel' ? 'skip' : defaultDuplicatePolicy);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to check duplicates.');
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sample Files & Quick Test Bar */}
      <Panel
        title="Upload NIFTY 50 EOD Option Chain CSV"
        subtitle="Supports NSE side-by-side layout (CALLS | STRIKE | PUTS), duplicate headers (OI / OI.1), title rows, and flat normalized CSVs"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/samples/nifty_eod_2026_12_11.csv"
              download="nifty_eod_2026_12_11.csv"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700/80 bg-[#0B101B] hover:bg-slate-800 text-xs text-slate-300 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Sample Day 1</span>
            </a>
            <button
              type="button"
              onClick={() => handleLoadSample('day1')}
              className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              Load Sample Day 1
            </button>
            <button
              type="button"
              onClick={() => handleLoadSample('day2')}
              className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              Load Sample Day 2
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Drag & Drop Area */}
          <div className="lg:col-span-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFileSelected(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors flex flex-col items-center justify-center min-h-[210px] ${
                dragActive
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-slate-700 hover:border-slate-500 bg-[#0B101B]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileSelected(f);
                  e.target.value = '';
                }}
              />
              <UploadCloud className="w-8 h-8 text-blue-400 mb-3" />
              <p className="text-sm font-medium text-slate-100">
                {filename ? filename : 'Drop NSE Option Chain CSV here'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                or click to browse local .csv file (max 15 MB)
              </p>
              {parsedDoc && (
                <p className="text-xs font-mono text-emerald-400 mt-3">
                  Parsed {parsedDoc.rows.length} raw rows · Header at row{' '}
                  {parsedDoc.detectedHeaderRowIndex + 1}
                </p>
              )}
            </div>
          </div>

          {/* Mandatory Metadata Form */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Trade Date (Required)
                </label>
                <input
                  type="date"
                  value={tradeDate}
                  onChange={(e) => setTradeDate(e.target.value)}
                  className="w-full bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Expiry Date (Required)
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Instrument
                </label>
                <input
                  type="text"
                  value={instrument}
                  onChange={(e) => setInstrument(e.target.value.toUpperCase())}
                  placeholder="NIFTY 50"
                  className="w-full bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Spot Price (Optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.05"
                    value={spotPriceInput}
                    onChange={(e) => setSpotPriceInput(e.target.value)}
                    placeholder="Leave blank if unavailable"
                    className="w-full bg-[#0B101B] border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                  {parsedDoc?.detectedSpotHint && (
                    <button
                      type="button"
                      onClick={() => setSpotPriceInput(String(parsedDoc.detectedSpotHint))}
                      className="px-2.5 py-2 rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Use {parsedDoc.detectedSpotHint}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-400">
              Trade Date and Expiry Date are never guessed from filenames. Every uploaded CSV is preserved in its original form under date-wise local storage.
            </p>
          </div>
        </div>
      </Panel>

      {/* Error & Success Feedback */}
      {parseError && (
        <div className="bg-rose-950/30 border border-rose-800/70 rounded-lg p-4 flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <p className="text-sm text-rose-200">{parseError}</p>
        </div>
      )}

      {importResult && (
        <div className="bg-emerald-950/30 border border-emerald-800/70 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-emerald-200">
                Imported {importResult.total} option records ({importResult.instrument} ·{' '}
                {importResult.tradeDate} · Exp {importResult.expiryDate})
              </p>
              <p className="text-xs text-emerald-300/80 font-mono mt-0.5">
                Inserted: {importResult.inserted} · Replaced: {importResult.replaced} · Skipped:{' '}
                {importResult.skipped}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Mapping & Preview Section */}
      {parsedDoc && mapping && normalizedOutput && (
        <>
          <Panel
            title="Column Mapping & Header Detection"
            subtitle={`Detected ${
              mapping.layout === 'nse_side_by_side'
                ? 'NSE Side-by-Side (CALLS | STRIKE | PUTS)'
                : 'Normalized Flat (CE/PE per row)'
            } · ${normalizedOutput.uniqueStrikesCount} strikes (${normalizedOutput.records.length} CE/PE records)`}
            actions={
              <button
                type="button"
                onClick={() => setShowMapping((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-700 bg-[#0B101B] hover:bg-slate-800 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{showMapping ? 'Hide Column Mapper' : 'Configure Mapping'}</span>
              </button>
            }
          >
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-400">Header Row:</span>
                <select
                  value={mapping.headerRowIndex}
                  onChange={(e) => handleHeaderRowChange(Number(e.target.value))}
                  className="bg-[#0B101B] border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-200"
                >
                  {parsedDoc.rows.slice(0, 15).map((r, idx) => (
                    <option key={idx} value={idx}>
                      Row {idx + 1}: {r.slice(0, 4).join(' | ').slice(0, 45)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-400">CSV Layout:</span>
                <select
                  value={mapping.layout}
                  onChange={(e) =>
                    setMapping({
                      ...mapping,
                      layout: e.target.value as ColumnMappingConfig['layout'],
                    })
                  }
                  className="bg-[#0B101B] border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="nse_side_by_side">NSE Side-by-Side (CALLS | STRIKE | PUTS)</option>
                  <option value="normalized_flat">Normalized Flat (Option Type per row)</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-400">Strike Column:</span>
                <select
                  value={mapping.strikeCol ?? ''}
                  onChange={(e) =>
                    setMapping({
                      ...mapping,
                      strikeCol: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="bg-[#0B101B] border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="">-- Select --</option>
                  {parsedDoc.headers.map((h, idx) => (
                    <option key={idx} value={idx}>
                      Col {idx + 1}: {h || '(blank)'}
                    </option>
                  ))}
                </select>
              </div>

              {mapping.layout === 'normalized_flat' && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">Option Type Column:</span>
                  <select
                    value={mapping.optionTypeCol ?? ''}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        optionTypeCol: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="bg-[#0B101B] border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="">-- Select --</option>
                    {parsedDoc.headers.map((h, idx) => (
                      <option key={idx} value={idx}>
                        Col {idx + 1}: {h || '(blank)'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {showMapping && (
              <div className="mt-4 pt-4 border-t border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <h3 className="text-xs font-semibold text-rose-400 mb-2">
                    {mapping.layout === 'nse_side_by_side'
                      ? 'CALLS (CE) Column Mapping'
                      : 'Data Column Mapping'}
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {SIDE_FIELDS.map((f) => (
                      <label key={f.key} className="block text-xs">
                        <span className="text-slate-400 block mb-1">{f.label}</span>
                        <select
                          value={mapping.ce[f.key] ?? ''}
                          onChange={(e) => updateSideColumn('ce', f.key, e.target.value)}
                          className="w-full bg-[#0B101B] border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                        >
                          <option value="">Not mapped</option>
                          {parsedDoc.headers.map((h, idx) => (
                            <option key={idx} value={idx}>
                              C{idx + 1}: {h || '(blank)'}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>

                {mapping.layout === 'nse_side_by_side' && (
                  <div>
                    <h3 className="text-xs font-semibold text-emerald-400 mb-2">
                      PUTS (PE) Column Mapping
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {SIDE_FIELDS.map((f) => (
                        <label key={f.key} className="block text-xs">
                          <span className="text-slate-400 block mb-1">{f.label}</span>
                          <select
                            value={mapping.pe[f.key] ?? ''}
                            onChange={(e) => updateSideColumn('pe', f.key, e.target.value)}
                            className="w-full bg-[#0B101B] border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                          >
                            <option value="">Not mapped</option>
                            {parsedDoc.headers.map((h, idx) => (
                              <option key={idx} value={idx}>
                                C{idx + 1}: {h || '(blank)'}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </Panel>

          {/* Validation Panel */}
          {(blockingErrors.length > 0 || warnings.length > 0) && (
            <Panel title="Validation Checks">
              <div className="space-y-2 text-xs">
                {blockingErrors.map((err, idx) => (
                  <div key={`err-${idx}`} className="text-rose-300 flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    <span>{err}</span>
                  </div>
                ))}
                {warnings.slice(0, 8).map((w, idx) => (
                  <div key={`warn-${idx}`} className="text-amber-300/90 flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{w.message}</span>
                  </div>
                ))}
                {warnings.length > 8 && (
                  <p className="text-slate-400">
                    +{warnings.length - 8} additional non-blocking warnings.
                  </p>
                )}
              </div>
            </Panel>
          )}

          {/* Duplicate Conflict Choice Modal/Banner */}
          {duplicatePrompt && (
            <div className="bg-amber-950/30 border border-amber-700/70 rounded-lg p-5 space-y-3">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-amber-200">
                    Duplicate Records Detected for {instrument} ({tradeDate} · Exp {expiryDate})
                  </h3>
                  <p className="text-xs text-amber-200/80 mt-1">
                    {duplicatePrompt.duplicateCount} of {duplicatePrompt.incomingCount} incoming
                    CE/PE records already exist in SQLite for this date and expiry. Choose how to
                    proceed:
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => executeImport('skip')}
                  className="px-3.5 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer"
                >
                  Skip Duplicates ({duplicatePrompt.incomingCount - duplicatePrompt.duplicateCount}{' '}
                  new)
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => executeImport('replace')}
                  className="px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer"
                >
                  Replace Existing Records
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => executeImport('cancel')}
                  className="px-3.5 py-2 rounded-md border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-300 cursor-pointer"
                >
                  Cancel Import
                </button>
              </div>
            </div>
          )}

          {/* Normalized Preview Table */}
          <Panel
            title="Normalized Option Chain Preview"
            subtitle={`Showing first ${Math.min(15, normalizedOutput.previewPaired.length)} of ${normalizedOutput.previewPaired.length} normalized strikes`}
            actions={
              <button
                type="button"
                disabled={importing || blockingErrors.length > 0}
                onClick={handleConfirmClick}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>
                  {importing
                    ? 'Importing to SQLite...'
                    : `Confirm & Import (${normalizedOutput.records.length} rows)`}
                </span>
              </button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 px-2 text-right font-medium">CE OI</th>
                    <th className="py-2 px-2 text-right font-medium">CE Chng OI</th>
                    <th className="py-2 px-2 text-right font-medium">CE Vol</th>
                    <th className="py-2 px-2 text-right font-medium">CE IV</th>
                    <th className="py-2 px-2 text-right font-medium">CE LTP</th>
                    <th className="py-2 px-3 text-center font-semibold text-slate-200 bg-[#131B2B]">
                      STRIKE
                    </th>
                    <th className="py-2 px-2 text-right font-medium">PE LTP</th>
                    <th className="py-2 px-2 text-right font-medium">PE IV</th>
                    <th className="py-2 px-2 text-right font-medium">PE Vol</th>
                    <th className="py-2 px-2 text-right font-medium">PE Chng OI</th>
                    <th className="py-2 px-2 text-right font-medium">PE OI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                  {normalizedOutput.previewPaired.slice(0, 15).map((row) => (
                    <tr key={row.strike_price} className="hover:bg-slate-800/30">
                      <td className="py-2 px-2 text-right text-slate-200">
                        {formatNumber(row.ce?.oi)}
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
                      <td className="py-2 px-2 text-right text-slate-300">
                        {formatNumber(row.ce?.volume)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-300">
                        {formatPrice(row.ce?.iv)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-100">
                        {formatPrice(row.ce?.ltp)}
                      </td>
                      <td className="py-2 px-3 text-center font-semibold text-amber-300 bg-[#131B2B]">
                        {formatStrike(row.strike_price)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-100">
                        {formatPrice(row.pe?.ltp)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-300">
                        {formatPrice(row.pe?.iv)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-300">
                        {formatNumber(row.pe?.volume)}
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
                      <td className="py-2 px-2 text-right text-slate-200">
                        {formatNumber(row.pe?.oi)}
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
