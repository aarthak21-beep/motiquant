import { useCallback, useEffect, useState } from 'react';
import {
  fetchAppContext,
  fetchFullAnalytics,
  fetchHistoricalTrend,
} from './api/client';
import { Layout, type PageId } from './components/Layout';
import { ErrorBanner } from './components/SharedUi';
import { CsvUploadPage } from './pages/CsvUploadPage';
import { DashboardPage } from './pages/DashboardPage';
import { HistoricalAnalysisPage } from './pages/HistoricalAnalysisPage';
import { MaxPainPage } from './pages/MaxPainPage';
import { OiAnalysisPage } from './pages/OiAnalysisPage';
import { OptionChainPage } from './pages/OptionChainPage';
import { PcrAnalysisPage } from './pages/PcrAnalysisPage';
import { SettingsPage } from './pages/SettingsPage';
import { SupportResistancePage } from './pages/SupportResistancePage';
import { UploadHistoryPage } from './pages/UploadHistoryPage';
import type {
  AppContextResponse,
  FullAnalyticsResponse,
  HistoricalTrendPoint,
} from './types';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [context, setContext] = useState<AppContextResponse | null>(null);
  const [selectedInstrument, setSelectedInstrument] = useState<string>('NIFTY 50');
  const [selectedExpiry, setSelectedExpiry] = useState<string>('');
  const [selectedTradeDate, setSelectedTradeDate] = useState<string>('');

  const [analytics, setAnalytics] = useState<FullAnalyticsResponse | null>(null);
  const [trend, setTrend] = useState<HistoricalTrendPoint[]>([]);
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const loadContext = useCallback(
    async (preferredSlice?: { tradeDate: string; expiryDate: string; instrument: string }) => {
      try {
        const ctx = await fetchAppContext();
        setContext(ctx);

        const targetInst =
          preferredSlice?.instrument ||
          (ctx.instruments.includes(selectedInstrument)
            ? selectedInstrument
            : ctx.instruments[0] || ctx.settings.default_instrument);

        const expiries = ctx.expiries_by_instrument[targetInst] || [];
        const targetExpiry =
          preferredSlice?.expiryDate &&
          expiries.some((e) => e.expiry_date === preferredSlice.expiryDate)
            ? preferredSlice.expiryDate
            : expiries.some((e) => e.expiry_date === selectedExpiry)
              ? selectedExpiry
              : expiries[0]?.expiry_date || '';

        const expObj = expiries.find((e) => e.expiry_date === targetExpiry);
        const dates = expObj?.trade_dates || [];
        const targetDate =
          preferredSlice?.tradeDate && dates.includes(preferredSlice.tradeDate)
            ? preferredSlice.tradeDate
            : dates.includes(selectedTradeDate)
              ? selectedTradeDate
              : dates[0] || '';

        setSelectedInstrument(targetInst);
        setSelectedExpiry(targetExpiry);
        setSelectedTradeDate(targetDate);
      } catch (err) {
        setGlobalError(
          err instanceof Error ? err.message : 'Failed to connect to MotiQuant SQLite server.'
        );
      }
    },
    [selectedInstrument, selectedExpiry, selectedTradeDate]
  );

  useEffect(() => {
    loadContext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedTradeDate || !selectedExpiry || !selectedInstrument) {
      setAnalytics(null);
      setTrend([]);
      return;
    }

    let cancelled = false;
    setLoadingData(true);
    setGlobalError(null);

    Promise.all([
      fetchFullAnalytics(selectedTradeDate, selectedExpiry, selectedInstrument),
      fetchHistoricalTrend(selectedExpiry, selectedInstrument),
    ])
      .then(([anaRes, trendRes]) => {
        if (!cancelled) {
          setAnalytics(anaRes);
          setTrend(trendRes.points);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setGlobalError(err instanceof Error ? err.message : 'Failed to load analytics.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTradeDate, selectedExpiry, selectedInstrument]);

  const handleChangeInstrument = (inst: string) => {
    setSelectedInstrument(inst);
    const exps = context?.expiries_by_instrument[inst] || [];
    const nextExp = exps[0]?.expiry_date || '';
    setSelectedExpiry(nextExp);
    setSelectedTradeDate(exps[0]?.trade_dates[0] || '');
  };

  const handleChangeExpiry = (exp: string) => {
    setSelectedExpiry(exp);
    const exps = context?.expiries_by_instrument[selectedInstrument] || [];
    const found = exps.find((e) => e.expiry_date === exp);
    setSelectedTradeDate(found?.trade_dates[0] || '');
  };

  const availableDatesForExpiry =
    context?.expiries_by_instrument[selectedInstrument]?.find(
      (e) => e.expiry_date === selectedExpiry
    )?.trade_dates ?? [];

  const hasAnyData = (context?.db_stats.total_records ?? 0) > 0;

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      context={context}
      selectedInstrument={selectedInstrument}
      selectedExpiry={selectedExpiry}
      selectedTradeDate={selectedTradeDate}
      onChangeInstrument={handleChangeInstrument}
      onChangeExpiry={handleChangeExpiry}
      onChangeTradeDate={setSelectedTradeDate}
    >
      {globalError && (
        <div className="mb-4">
          <ErrorBanner message={globalError} onRetry={() => loadContext()} />
        </div>
      )}

      {activePage === 'dashboard' && (
        <DashboardPage
          analytics={analytics}
          loading={loadingData}
          hasAnyData={hasAnyData}
          onNavigate={setActivePage}
        />
      )}

      {activePage === 'upload' && (
        <CsvUploadPage
          defaultInstrument={context?.settings.default_instrument || 'NIFTY 50'}
          defaultDuplicatePolicy={context?.settings.default_duplicate_policy || 'skip'}
          onImportSuccess={async (meta) => {
            await loadContext(meta);
          }}
        />
      )}

      {activePage === 'option-chain' && (
        <OptionChainPage
          tradeDate={selectedTradeDate}
          expiryDate={selectedExpiry}
          instrument={selectedInstrument}
          defaultPageSize={context?.settings.table_page_size || 25}
          analytics={analytics}
          onNavigate={setActivePage}
        />
      )}

      {activePage === 'oi-analysis' && (
        <OiAnalysisPage
          analytics={analytics}
          loading={loadingData}
          onNavigate={setActivePage}
        />
      )}

      {activePage === 'pcr-analysis' && (
        <PcrAnalysisPage
          analytics={analytics}
          trend={trend}
          loading={loadingData}
          onNavigate={setActivePage}
        />
      )}

      {activePage === 'max-pain' && (
        <MaxPainPage
          analytics={analytics}
          trend={trend}
          loading={loadingData}
          onNavigate={setActivePage}
        />
      )}

      {activePage === 'support-resistance' && (
        <SupportResistancePage
          analytics={analytics}
          loading={loadingData}
          onNavigate={setActivePage}
        />
      )}

      {activePage === 'historical' && (
        <HistoricalAnalysisPage
          expiryDate={selectedExpiry}
          instrument={selectedInstrument}
          availableDates={availableDatesForExpiry}
          trend={trend}
          onNavigate={setActivePage}
        />
      )}

      {activePage === 'upload-history' && (
        <UploadHistoryPage
          onNavigate={setActivePage}
          onSelectSlice={(td, exp, inst) => {
            setSelectedInstrument(inst);
            setSelectedExpiry(exp);
            setSelectedTradeDate(td);
          }}
          onRefreshContext={() => loadContext()}
        />
      )}

      {activePage === 'settings' && (
        <SettingsPage
          settings={
            context?.settings || {
              default_instrument: 'NIFTY 50',
              default_duplicate_policy: 'skip',
              table_page_size: 25,
              atm_range_default: 15,
            }
          }
          selectedInstrument={selectedInstrument}
          selectedExpiry={selectedExpiry}
          selectedTradeDate={selectedTradeDate}
          onRefreshContext={() => loadContext()}
        />
      )}
    </Layout>
  );
}
