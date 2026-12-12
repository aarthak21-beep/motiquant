import type {
  AppContextResponse,
  AppSettings,
  DuplicatePolicy,
  FullAnalyticsResponse,
  HistoricalComparisonResponse,
  HistoricalTrendPoint,
  OptionRecordInput,
  PairedStrikeRow,
  UploadHistoryEntry,
} from '../types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchAppContext(): Promise<AppContextResponse> {
  return requestJson<AppContextResponse>('/api/context');
}

export function fetchFullAnalytics(
  tradeDate: string,
  expiryDate: string,
  instrument: string
): Promise<FullAnalyticsResponse> {
  const params = new URLSearchParams({ tradeDate, expiryDate, instrument });
  return requestJson<FullAnalyticsResponse>(`/api/analytics?${params.toString()}`);
}

export interface OptionChainQuery {
  tradeDate: string;
  expiryDate: string;
  instrument: string;
  search?: string;
  minStrike?: string;
  maxStrike?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface PaginatedOptionChainResponse {
  summary: FullAnalyticsResponse['summary'];
  rows: PairedStrikeRow[];
  pagination: {
    page: number;
    pageSize: number;
    totalRows: number;
    totalPages: number;
  };
}

export function fetchOptionChainPage(
  query: OptionChainQuery
): Promise<PaginatedOptionChainResponse> {
  const params = new URLSearchParams();
  params.set('tradeDate', query.tradeDate);
  params.set('expiryDate', query.expiryDate);
  params.set('instrument', query.instrument);
  if (query.search) params.set('search', query.search);
  if (query.minStrike) params.set('minStrike', query.minStrike);
  if (query.maxStrike) params.set('maxStrike', query.maxStrike);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortDir) params.set('sortDir', query.sortDir);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  return requestJson<PaginatedOptionChainResponse>(`/api/option-chain?${params.toString()}`);
}

export function fetchHistoricalTrend(
  expiryDate: string,
  instrument: string
): Promise<{ expiry_date: string; instrument: string; points: HistoricalTrendPoint[] }> {
  const params = new URLSearchParams({ expiryDate, instrument });
  return requestJson(`/api/historical/trend?${params.toString()}`);
}

export function fetchHistoricalComparison(
  dateA: string,
  dateB: string,
  expiryDate: string,
  instrument: string
): Promise<HistoricalComparisonResponse> {
  const params = new URLSearchParams({ dateA, dateB, expiryDate, instrument });
  return requestJson<HistoricalComparisonResponse>(
    `/api/historical/compare?${params.toString()}`
  );
}

export function checkDuplicateKeys(
  tradeDate: string,
  expiryDate: string,
  instrument: string,
  keys: Array<{ option_type: 'CE' | 'PE'; strike_price: number }>
): Promise<{ existing_slice_records: number; duplicate_count: number; incoming_count: number }> {
  return requestJson('/api/uploads/check-duplicates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tradeDate, expiryDate, instrument, keys }),
  });
}

export async function submitCsvImport(params: {
  file: File | null;
  rawCsvText: string;
  filename: string;
  tradeDate: string;
  expiryDate: string;
  instrument: string;
  spotPrice: number | null;
  duplicatePolicy: DuplicatePolicy;
  records: OptionRecordInput[];
}): Promise<{
  success?: boolean;
  cancelled?: boolean;
  inserted_count: number;
  replaced_count: number;
  skipped_count: number;
  total_processed: number;
}> {
  const form = new FormData();
  if (params.file) {
    form.append('file', params.file);
  }
  form.append(
    'payload',
    JSON.stringify({
      tradeDate: params.tradeDate,
      expiryDate: params.expiryDate,
      instrument: params.instrument,
      spotPrice: params.spotPrice,
      duplicatePolicy: params.duplicatePolicy,
      filename: params.filename,
      rawCsvText: params.file ? undefined : params.rawCsvText,
      records: params.records,
    })
  );

  const res = await fetch('/api/uploads/import', {
    method: 'POST',
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Import failed (${res.status})`);
  }
  return data;
}

export function fetchUploadHistory(): Promise<{ uploads: UploadHistoryEntry[] }> {
  return requestJson('/api/uploads');
}

export function deleteUploadEntry(id: number, deleteData: boolean): Promise<{ deleted: boolean }> {
  return requestJson(`/api/uploads/${id}?deleteData=${deleteData ? 'true' : 'false'}`, {
    method: 'DELETE',
  });
}

export function updateAppSettings(
  settings: Partial<AppSettings>
): Promise<AppSettings> {
  return requestJson<AppSettings>('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
}

export async function restoreBackupFile(
  file: File
): Promise<{ restored: boolean; format: string; records: number }> {
  const form = new FormData();
  form.append('backup', file);
  const res = await fetch('/api/backup/restore', {
    method: 'POST',
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Restore failed (${res.status})`);
  }
  return data;
}

export function resetAllDatabaseData(): Promise<{ reset: boolean }> {
  return requestJson('/api/database/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'RESET_ALL_DATA' }),
  });
}
