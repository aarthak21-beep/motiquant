import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  CalendarRange,
  Database,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Menu,
  Scale,
  Settings,
  ShieldAlert,
  Table2,
  Target,
  Upload,
  X,
} from 'lucide-react';
import type { AppContextResponse } from '../types';
import { formatDateReadable } from '../utils/formatters';

export type PageId =
  | 'dashboard'
  | 'upload'
  | 'option-chain'
  | 'oi-analysis'
  | 'pcr-analysis'
  | 'max-pain'
  | 'support-resistance'
  | 'historical'
  | 'upload-history'
  | 'settings';

export interface NavItem {
  id: PageId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'upload', label: 'CSV Upload', shortLabel: 'Upload', icon: Upload },
  { id: 'option-chain', label: 'Option Chain', shortLabel: 'Chain', icon: Table2 },
  { id: 'oi-analysis', label: 'OI Analysis', shortLabel: 'OI', icon: BarChart3 },
  { id: 'pcr-analysis', label: 'PCR Analysis', shortLabel: 'PCR', icon: Scale },
  { id: 'max-pain', label: 'Max Pain', shortLabel: 'Max Pain', icon: Target },
  { id: 'support-resistance', label: 'Support & Resistance', shortLabel: 'S&R', icon: ShieldAlert },
  { id: 'historical', label: 'Historical Analysis', shortLabel: 'History', icon: CalendarRange },
  { id: 'upload-history', label: 'Upload History', shortLabel: 'Uploads', icon: History },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

interface LayoutProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  context: AppContextResponse | null;
  selectedInstrument: string;
  selectedExpiry: string;
  selectedTradeDate: string;
  onChangeInstrument: (inst: string) => void;
  onChangeExpiry: (exp: string) => void;
  onChangeTradeDate: (dt: string) => void;
  children: React.ReactNode;
}

export function Layout({
  activePage,
  onNavigate,
  context,
  selectedInstrument,
  selectedExpiry,
  selectedTradeDate,
  onChangeInstrument,
  onChangeExpiry,
  onChangeTradeDate,
  children,
}: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const instruments = context?.instruments ?? ['NIFTY 50'];
  const expiries = context?.expiries_by_instrument[selectedInstrument] ?? [];
  const activeExpiryObj = expiries.find((e) => e.expiry_date === selectedExpiry);
  const tradeDates = activeExpiryObj?.trade_dates ?? [];

  const activeNav = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];

  const handleExportOptionChainCsv = () => {
    if (!selectedTradeDate || !selectedExpiry) return;
    const params = new URLSearchParams({
      tradeDate: selectedTradeDate,
      expiryDate: selectedExpiry,
      instrument: selectedInstrument,
      format: 'csv',
    });
    window.location.href = `/api/export/option-chain?${params.toString()}`;
  };

  const handleExportExcel = () => {
    if (!selectedTradeDate || !selectedExpiry) return;
    const params = new URLSearchParams({
      tradeDate: selectedTradeDate,
      expiryDate: selectedExpiry,
      instrument: selectedInstrument,
      format: 'xls',
    });
    window.location.href = `/api/export/option-chain?${params.toString()}`;
  };

  const mobilePrimaryTabs: PageId[] = [
    'dashboard',
    'option-chain',
    'upload',
    'oi-analysis',
  ];

  return (
    <div className="min-h-screen bg-[#080C14] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 bg-[#0B101B] border-r border-slate-800/90 lg:sticky lg:top-0 lg:h-screen">
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-blue-500 shrink-0" />
          <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
            MOTIQUANT PRO
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors text-left cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600/15 text-blue-400 border border-blue-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 text-xs text-slate-400 space-y-1.5">
          <div className="flex items-center justify-between">
            <span>Local SQLite</span>
            <span className="font-mono tabular-nums text-slate-300">
              {context ? `${context.db_stats.total_records.toLocaleString('en-IN')} rows` : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Trading Days</span>
            <span className="font-mono tabular-nums text-slate-300">
              {context ? context.db_stats.total_days : '—'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#0B101B]/95 backdrop-blur border-b border-slate-800/90">
          <div className="px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2 lg:hidden">
                <Activity className="w-4 h-4 text-blue-500 shrink-0" />
                <span className="font-display text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
                  MOTIQUANT PRO
                </span>
                <span className="text-slate-600">/</span>
              </div>
              <h1 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
                {activeNav.label}
              </h1>
            </div>

            {/* Slice Selectors & Quick Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Select Instrument"
                value={selectedInstrument}
                onChange={(e) => onChangeInstrument(e.target.value)}
                className="bg-[#0E1420] border border-slate-700/80 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-blue-500"
              >
                {instruments.map((inst) => (
                  <option key={inst} value={inst}>
                    {inst}
                  </option>
                ))}
              </select>

              <select
                aria-label="Select Expiry Date"
                value={selectedExpiry}
                onChange={(e) => onChangeExpiry(e.target.value)}
                disabled={expiries.length === 0}
                className="bg-[#0E1420] border border-slate-700/80 rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500 disabled:opacity-50"
              >
                {expiries.length === 0 ? (
                  <option value="">Exp: None</option>
                ) : (
                  expiries.map((exp) => (
                    <option key={exp.expiry_date} value={exp.expiry_date}>
                      Exp: {formatDateReadable(exp.expiry_date)}
                    </option>
                  ))
                )}
              </select>

              <select
                aria-label="Select Trading Date"
                value={selectedTradeDate}
                onChange={(e) => onChangeTradeDate(e.target.value)}
                disabled={tradeDates.length === 0}
                className="bg-[#0E1420] border border-slate-700/80 rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500 disabled:opacity-50"
              >
                {tradeDates.length === 0 ? (
                  <option value="">Date: None</option>
                ) : (
                  tradeDates.map((dt) => (
                    <option key={dt} value={dt}>
                      {formatDateReadable(dt)}
                    </option>
                  ))
                )}
              </select>

              {selectedTradeDate && selectedExpiry && (
                <div className="hidden sm:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleExportOptionChainCsv}
                    title="Export Normalized CSV"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700/80 bg-[#0E1420] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5 text-slate-400" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    title="Export Excel Workbook (.xls)"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700/80 bg-[#0E1420] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Excel</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload CSV</span>
              </button>
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto pb-24 lg:pb-8">
          {children}
        </main>

        {/* Financial Disclaimer Footer */}
        <footer className="border-t border-slate-800/80 bg-[#0B101B] px-4 lg:px-6 py-4 mb-16 lg:mb-0">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
            <p>
              MotiQuant is an analytical tool for educational and personal research purposes. It does not provide guaranteed trading signals or financial advice.
            </p>
            <div className="flex items-center gap-2 shrink-0 text-slate-500">
              <span>MOTIQUANT PRO</span>
              <span aria-hidden="true">·</span>
              <span>Local SQLite Storage</span>
            </div>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B101B]/95 backdrop-blur border-t border-slate-800/90 flex items-center justify-around px-1 py-1"
      >
        {mobilePrimaryTabs.map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                setMobileMenuOpen(false);
              }}
              className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                active ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
            mobileMenuOpen ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {mobileMenuOpen ? <X className="w-4 h-4 mb-0.5" /> : <Menu className="w-4 h-4 mb-0.5" />}
          <span>More</span>
        </button>
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-30 bg-black/70 flex flex-col justify-end pb-16">
          <div className="bg-[#0E1420] border-t border-slate-800 rounded-t-xl p-4 max-h-[75vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
              <span className="text-sm font-semibold text-slate-100">All Modules</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-2.5 px-3 py-3 rounded-lg border text-xs font-medium text-left cursor-pointer ${
                      active
                        ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                        : 'bg-[#0B101B] border-slate-800 text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
