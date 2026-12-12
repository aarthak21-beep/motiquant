export type OptionType = 'CE' | 'PE';

export type DuplicatePolicy = 'skip' | 'replace' | 'cancel';

export type BuildupType =
  | 'Long Buildup'
  | 'Short Buildup'
  | 'Short Covering'
  | 'Long Unwinding'
  | 'Neutral'
  | 'Insufficient Data';

export interface OptionRecordInput {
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

export interface OptionLegData {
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
  buildup: BuildupType;
  is_itm: boolean | null;
}

export interface PairedStrikeRow {
  strike_price: number;
  ce: OptionLegData | null;
  pe: OptionLegData | null;
  total_oi: number;
  strike_pcr: number | null;
  is_atm: boolean;
}

export interface MarketSummary {
  trade_date: string;
  expiry_date: string;
  instrument: string;
  spot_price: number | null;
  total_ce_oi: number | null;
  total_pe_oi: number | null;
  total_ce_oi_change: number | null;
  total_pe_oi_change: number | null;
  total_ce_volume: number | null;
  total_pe_volume: number | null;
  pcr_oi: number | null;
  pcr_volume: number | null;
  max_pain: number | null;
  highest_ce_oi_strike: number | null;
  highest_ce_oi: number | null;
  highest_pe_oi_strike: number | null;
  highest_pe_oi: number | null;
  highest_ce_oi_add_strike: number | null;
  highest_ce_oi_add: number | null;
  highest_pe_oi_add_strike: number | null;
  highest_pe_oi_add: number | null;
  atm_strike: number | null;
  strike_count: number;
  calculated_at: string;
}

export interface MaxPainPoint {
  strike: number;
  ce_payout: number;
  pe_payout: number;
  total_payout: number;
}

export interface SupportResistanceLevel {
  strike_price: number;
  side: OptionType;
  oi: number;
  change_in_oi: number | null;
  share_pct: number;
  strength: 'Primary' | 'Secondary' | 'Moderate';
}

export interface ConcentrationZone {
  start_strike: number;
  end_strike: number;
  combined_oi: number;
  ce_oi: number;
  pe_oi: number;
  share_pct: number;
}

export interface SignificantOiAddition {
  strike_price: number;
  side: OptionType;
  change_in_oi: number;
  oi: number | null;
  ltp: number | null;
  buildup: BuildupType;
}

export interface BuildupBucket {
  type: BuildupType;
  ce_count: number;
  pe_count: number;
  total_count: number;
}

export interface FullAnalyticsResponse {
  summary: MarketSummary;
  strikes: PairedStrikeRow[];
  max_pain_curve: MaxPainPoint[];
  support_levels: SupportResistanceLevel[];
  resistance_levels: SupportResistanceLevel[];
  concentration_zones: ConcentrationZone[];
  significant_additions: SignificantOiAddition[];
  significant_unwindings: SignificantOiAddition[];
  buildup_summary: BuildupBucket[];
}

export interface HistoricalTrendPoint {
  trade_date: string;
  spot_price: number | null;
  total_ce_oi: number | null;
  total_pe_oi: number | null;
  total_ce_oi_change: number | null;
  total_pe_oi_change: number | null;
  total_ce_volume: number | null;
  total_pe_volume: number | null;
  pcr_oi: number | null;
  pcr_volume: number | null;
  max_pain: number | null;
  highest_ce_oi_strike: number | null;
  highest_pe_oi_strike: number | null;
}

export interface StrikeMovementRow {
  strike_price: number;
  date_a_ce_oi: number | null;
  date_b_ce_oi: number | null;
  ce_oi_diff: number | null;
  date_a_pe_oi: number | null;
  date_b_pe_oi: number | null;
  pe_oi_diff: number | null;
  date_a_ce_ltp: number | null;
  date_b_ce_ltp: number | null;
  date_a_pe_ltp: number | null;
  date_b_pe_ltp: number | null;
}

export interface HistoricalComparisonResponse {
  date_a: string;
  date_b: string;
  expiry_date: string;
  instrument: string;
  summary_a: MarketSummary | null;
  summary_b: MarketSummary | null;
  sr_a: {
    resistance: SupportResistanceLevel[];
    support: SupportResistanceLevel[];
  };
  sr_b: {
    resistance: SupportResistanceLevel[];
    support: SupportResistanceLevel[];
  };
  strike_movements: StrikeMovementRow[];
}

export interface UploadHistoryEntry {
  id: number;
  filename: string;
  original_file_path: string | null;
  trade_date: string;
  expiry_date: string;
  instrument: string;
  spot_price: number | null;
  row_count: number;
  inserted_count: number;
  replaced_count: number;
  skipped_count: number;
  duplicate_policy: DuplicatePolicy;
  status: 'success' | 'partial' | 'failed';
  error_message: string | null;
  uploaded_at: string;
}

export interface TradingDayMeta {
  trade_date: string;
  expiry_date: string;
  instrument: string;
  spot_price: number | null;
}

export interface ExpiryMeta {
  instrument: string;
  expiry_date: string;
  trade_dates: string[];
}

export interface AppSettings {
  default_instrument: string;
  default_duplicate_policy: DuplicatePolicy;
  table_page_size: number;
  atm_range_default: number;
}

export interface AppContextResponse {
  instruments: string[];
  expiries_by_instrument: Record<string, ExpiryMeta[]>;
  trading_days: TradingDayMeta[];
  settings: AppSettings;
  db_stats: {
    total_records: number;
    total_days: number;
    total_expiries: number;
    total_uploads: number;
  };
}

export interface CsvSideMapping {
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

export type CsvLayoutMode = 'nse_side_by_side' | 'normalized_flat';

export interface ColumnMappingConfig {
  layout: CsvLayoutMode;
  headerRowIndex: number;
  strikeCol: number | null;
  optionTypeCol: number | null;
  ce: CsvSideMapping;
  pe: CsvSideMapping;
}
